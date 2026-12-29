import { MercadoPagoConfig, Preference } from "mercadopago";
import { getSiteUrl } from "./mercadopago-config";

/** Ventana de pago de una orden (la misma que muestra OrderTimeOut). */
export const ORDER_PAYMENT_WINDOW_MS = 15 * 60 * 1000;

type OrderForPreference = {
  id: string;
  quantity: number;
  totalPrice: number;
  createdAt: Date;
  ticketTypeTitle: string;
};

/**
 * Crea la preferencia de Checkout Pro en la cuenta de la productora.
 * El monto sale de `Order.totalPrice`, calculado en el servidor por
 * `createSecureOrder` — nunca de lo que mande el cliente.
 */
export async function createOrderPreference(
  order: OrderForPreference,
  sellerAccessToken: string,
): Promise<string> {
  const siteUrl = getSiteUrl();
  if (!siteUrl) throw new Error("MP_SITE_URL no está configurado correctamente");

  const mercadopago = new MercadoPagoConfig({ accessToken: sellerAccessToken });
  const orderUrl = `${siteUrl}/orders/${order.id}`;
  const expiresAt = new Date(
    new Date(order.createdAt).getTime() + ORDER_PAYMENT_WINDOW_MS,
  );

  const preference = await new Preference(mercadopago).create({
    body: {
      items: [
        {
          id: order.id,
          title: `${order.ticketTypeTitle} x${order.quantity}`,
          quantity: 1,
          unit_price: order.totalPrice,
          currency_id: "ARS",
        },
      ],
      external_reference: order.id,
      metadata: { order_id: order.id },
      back_urls: {
        success: orderUrl,
        failure: orderUrl,
        pending: orderUrl,
      },
      auto_return: "approved",
      // MP rechaza pagos después de que la orden venció (si no, el pago se
      // aprobaba pero la orden ya estaba EXPIRED y se perdía en silencio).
      expires: true,
      expiration_date_to: expiresAt.toISOString(),
      notification_url: `${siteUrl}/api/mercadopago/pagos?o=${encodeURIComponent(order.id)}`,
    },
  });

  if (!preference.init_point) {
    throw new Error("MercadoPago no devolvió la URL de pago");
  }
  return preference.init_point;
}
