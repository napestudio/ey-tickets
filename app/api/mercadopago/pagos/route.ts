import MercadoPagoConfig, { Payment } from "mercadopago";
import { prisma } from "@/lib/prisma";
import { markOrderAsPaid } from "@/lib/api/order-payment";
import {
  getSellerAccessToken,
  isMercadoPagoUnauthorizedError,
  markAccountNeedsReconnect,
} from "@/lib/api/mercadopago-accounts";
import { verifyMercadoPagoSignature } from "@/lib/api/mercadopago-webhook";

/**
 * Webhook de pagos de entradas (Checkout Pro en la cuenta de la productora).
 *
 * Nunca confía en el payload: re-consulta el pago a la API de MP con el token
 * de la cuenta que cobró, y valida orden, cuenta (collector), monto y moneda
 * antes de emitir entradas.
 *
 * Query params:
 * - `o=<orderId>`: preferencias nuevas.
 * - `e=<eventId>`: LEGACY, preferencias creadas antes de la vinculación OAuth.
 *   Se puede quitar cuando ya no queden órdenes PENDING viejas.
 */

type ResolvedTarget = {
  orderId: string | null;
  paymentMethodId: string;
  expectedTotal: number | null;
  legacy: boolean;
};

async function resolveTarget(url: URL): Promise<ResolvedTarget | null> {
  const orderId = url.searchParams.get("o");
  if (orderId) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { paymentMethodId: true, totalPrice: true },
    });
    if (!order?.paymentMethodId) return null;
    return {
      orderId,
      paymentMethodId: order.paymentMethodId,
      expectedTotal: Number(order.totalPrice ?? 0),
      legacy: false,
    };
  }

  const eventId = url.searchParams.get("e");
  if (eventId) {
    const eventPayment = await prisma.eventPayment.findFirst({
      where: { eventId, paymentMethod: { type: "DIGITAL" } },
      select: { paymentMethodId: true },
    });
    if (!eventPayment) return null;
    return {
      orderId: null,
      paymentMethodId: eventPayment.paymentMethodId,
      expectedTotal: null,
      legacy: true,
    };
  }

  return null;
}

export async function POST(req: Request) {
  const rawBody = await req.text();

  let body: { topic?: string; type?: string; data?: { id?: string | number } };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return new Response(null, { status: 200 });
  }

  const topic = body.topic || body.type;
  const paymentId = body.data?.id !== undefined ? String(body.data.id) : null;
  // Algunas veces el topic es payment pero la respuesta no trae el objeto data
  if (topic !== "payment" || !paymentId) {
    return new Response(null, { status: 200 });
  }

  const signature = verifyMercadoPagoSignature(req, paymentId);
  if (signature === "invalid") {
    console.error("MP webhook: x-signature inválida", paymentId);
    return new Response(null, { status: 401 });
  }
  if (signature === "missing") {
    // Sin header: se sigue igual porque el pago se re-consulta a MP.
    console.warn("MP webhook: notificación sin x-signature", paymentId);
  }

  const url = new URL(req.url);

  try {
    const target = await resolveTarget(url);
    if (!target) {
      console.error("MP webhook: no se pudo resolver la orden/método", url.search);
      return new Response(null, { status: 200 });
    }

    const credentials = await getSellerAccessToken(target.paymentMethodId, "webhook");
    if (!credentials) {
      console.error("MP webhook: sin credenciales para el método", target.paymentMethodId);
      // 500: MP reintenta; si la productora reconecta la cuenta, el pago se procesa
      return new Response(null, { status: 500 });
    }

    const mp = new MercadoPagoConfig({ accessToken: credentials.accessToken });
    let payment;
    try {
      payment = await new Payment(mp).get({ id: paymentId });
    } catch (error) {
      if (credentials.accountId && isMercadoPagoUnauthorizedError(error)) {
        await markAccountNeedsReconnect(
          credentials.accountId,
          "MercadoPago rechazó el token al consultar un pago",
        );
      }
      throw error;
    }

    if (payment.status !== "approved") {
      return new Response(null, { status: 200 });
    }

    // MP puede devolver la metadata en snake_case (order_id) o camelCase (orderId)
    const paymentOrderId =
      payment.external_reference ??
      payment.metadata?.order_id ??
      payment.metadata?.orderId ??
      null;
    const orderId = target.orderId ?? paymentOrderId;

    if (!orderId || (target.orderId && paymentOrderId !== target.orderId)) {
      console.error("MP webhook: el pago no corresponde a la orden", {
        paymentId: payment.id,
        paymentOrderId,
        expected: target.orderId,
      });
      return new Response(null, { status: 200 });
    }

    if (
      credentials.mpUserId &&
      payment.collector_id !== undefined &&
      String(payment.collector_id) !== credentials.mpUserId
    ) {
      console.error("MP webhook: el pago no se cobró en la cuenta vinculada", payment.id);
      return new Response(null, { status: 200 });
    }

    if (payment.currency_id && payment.currency_id !== "ARS") {
      console.error("MP webhook: moneda inesperada", payment.id, payment.currency_id);
      return new Response(null, { status: 200 });
    }

    if (
      target.expectedTotal !== null &&
      (payment.transaction_amount ?? 0) + 0.01 < target.expectedTotal
    ) {
      console.error("MP webhook: monto pagado menor al total de la orden", {
        paymentId: payment.id,
        paid: payment.transaction_amount,
        expected: target.expectedTotal,
      });
      return new Response(null, { status: 200 });
    }

    if (target.legacy) {
      // Rama legacy: validar al menos que la orden sea del evento notificado
      const eventId = url.searchParams.get("e");
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { eventId: true },
      });
      if (!order || order.eventId !== eventId) {
        console.error("MP webhook (legacy): la orden no es del evento", orderId);
        return new Response(null, { status: 200 });
      }
    }

    await markOrderAsPaid(orderId, {
      mpPaymentId: String(payment.id),
      mpDateApproved: payment.date_approved ? new Date(payment.date_approved) : null,
      mpPaymentMethodId: payment.payment_method_id ?? null,
      mpPaymentTypeId: payment.payment_type_id ?? null,
      mpInstallments: payment.installments ?? null,
      mpAuthorizationCode: payment.authorization_code ?? null,
    });
  } catch (err) {
    console.error("MP webhook: error procesando notificación:", err);
    return new Response(null, { status: 500 });
  }

  return new Response(null, { status: 200 });
}
