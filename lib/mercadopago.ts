"use server";

import { UserError, rethrowUnlessUserError } from "@/lib/user-error";
import { redirect } from "next/navigation";
import { prisma } from "./prisma";
import * as Orders from "./api/orders";
import { createOrderPreference } from "./api/mercadopago";
import {
  getSellerAccessToken,
  isMercadoPagoUnauthorizedError,
  markAccountNeedsReconnect,
} from "./api/mercadopago-accounts";
import { getChargeableDigitalPaymentMethodIdByEvent } from "./api/payment-methods";
import {
  buyerDataSchema,
  type BuyerDataInput,
} from "./validation/payment-method";

/**
 * Inicia el pago con MercadoPago de una orden del checkout público.
 * Todo (monto, cuenta de la productora) sale de la DB: el cliente solo manda
 * el id de la orden y los datos del comprador.
 */
export async function createMercadoPagoOrder(
  orderId: string,
  buyerData: BuyerDataInput,
) {
  const buyer = buyerDataSchema.parse(buyerData);

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      eventId: true,
      quantity: true,
      totalPrice: true,
      createdAt: true,
      ticketType: { select: { title: true } },
    },
  });
  if (!order || order.status !== "PENDING") {
    throw new UserError("La orden ya no está disponible.");
  }

  const totalPrice = Number(order.totalPrice ?? 0);
  if (!(totalPrice > 0)) {
    throw new UserError("Esta orden no requiere pago.");
  }

  const paymentMethodId = await getChargeableDigitalPaymentMethodIdByEvent(
    order.eventId,
  );
  const credentials = paymentMethodId
    ? await getSellerAccessToken(paymentMethodId, "checkout")
    : null;
  if (!paymentMethodId || !credentials) {
    throw new UserError("MercadoPago no está disponible para este evento.");
  }

  const saved = await Orders.saveBuyerData(orderId, {
    ...buyer,
    paymentMethodId,
  });
  if (saved.count === 0) throw new UserError("La orden ya no está disponible.");

  let url: string;
  try {
    url = await createOrderPreference(
      {
        id: order.id,
        quantity: order.quantity,
        totalPrice,
        createdAt: order.createdAt,
        ticketTypeTitle: order.ticketType.title,
      },
      credentials.accessToken,
    );
  } catch (error) {
    console.error("[MP] Error creando preferencia", orderId, error);
    if (credentials.accountId && isMercadoPagoUnauthorizedError(error)) {
      // Token revocado desde la cuenta de la productora: pedir reconexión
      await markAccountNeedsReconnect(
        credentials.accountId,
        "MercadoPago rechazó el token al crear la preferencia",
      );
    }
    rethrowUnlessUserError(error, "Error generando Orden de mercado pago");
  }
  redirect(url);
}
