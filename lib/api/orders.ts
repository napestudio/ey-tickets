import { Prisma } from "@prisma/client";
import {prisma} from "../prisma";
import { getStats } from "./eventos";
import { checkoutEventPaymentsWhere } from "./mercadopago-accounts";
import { paymentWindowStart } from "./ticket-availability";

export type BuyerData = {
  name: string;
  lastName: string;
  dni: string;
  email: string;
  phone: string;
};

// Orders are created only inside a transaction that reserves the units first
// (reserveTicketUnits, lib/api/ticket-availability.ts): there is deliberately
// no plain createOrder helper here.

export async function getOrderById(orderId: string) {
  return await prisma.order.findUnique({
    where: {
      id: orderId,
    },
    include: {
      ticketType: true,
      event: {
        include: {
          // NEVER include the event's discountCode list here: this order goes
          // to the buyer's browser (/orders/[id]) and it leaked every code of
          // the event. The applied code's % comes from getOrderForCheckout.
          eventPayments: {
            // Solo métodos con los que hoy se puede cobrar (MP vinculado/activo)
            where: {
              AND: [
                { paymentMethod: { type: { in: ["DIGITAL", "TRANSFER"] } } },
                checkoutEventPaymentsWhere(),
              ],
            },
            include: {
              paymentMethod: {
                select: {
                  id: true,
                  type: true,
                  name: true,
                  cbu: true,
                  alias: true,
                  transferEmail: true,
                  instructions: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

export async function getOrderWithTickets(orderId: string) {
  return await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      tickets: true,
      event: true,
    },
  });
}

export async function getOrdersByEvent(eventId: string) {
  return await prisma.order.findMany({
    where: {
      eventId: eventId,
      status: "PAID",
    },
    include: {
      ticketType: true,
      event: true,
      tickets: true,
    },
  });
}

export async function getPaidOrdersDataByEvent(eventId: string) {
  return await prisma.order.findMany({
    where: {
      eventId: eventId,
      status: "PAID",
    },
    include: {
      tickets: {
        select: {
          id: true,
        },
      },
      ticketType: {
        select: {
          title: true,
        },
      },
    },
  });
}

/**
 * Public order page (/orders/[id], no login: the order id is the secret): the
 * order plus the % of the discount code applied to it, if any — only that
 * number, never the codes themselves.
 */
export async function getOrderForCheckout(orderId: string) {
  const order = await getOrderById(orderId);
  if (!order) return null;
  const applied = order.discountCode
    ? await prisma.discountCode.findUnique({
        where: { id: order.discountCode },
        select: { discount: true },
      })
    : null;
  return { ...order, appliedDiscountPercent: applied?.discount ?? null };
}

/**
 * Guarda los datos del comprador en una orden que sigue PENDING y dentro de su
 * ventana de pago (sus unidades siguen reservadas; ver ticket-availability.ts).
 * Devuelve count 0 si la orden ya fue procesada o venció, aunque el contador
 * del cliente no la haya marcado EXPIRED.
 */
export async function saveBuyerData(
  orderId: string,
  data: BuyerData & { paymentMethodId?: string },
) {
  return await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING", createdAt: { gt: paymentWindowStart() } },
    data,
  });
}

/** Única transición que el cliente puede pedir: PENDING → EXPIRED. */
export async function expirePendingOrder(orderId: string) {
  return await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING" },
    data: { status: "EXPIRED" },
  });
}

export async function getOrderByCustomizationToken(token: string) {
  return await prisma.order.findUnique({
    where: { customizationToken: token },
    include: {
      tickets: true,
      event: true,
      ticketType: true,
    },
  });
}

export async function markOrderAwaitingTransfer(
  orderId: string,
  data: BuyerData & { paymentMethodId: string },
) {
  // Same window as saveBuyerData: an expired checkout lost its reservation.
  return await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING", createdAt: { gt: paymentWindowStart() } },
    data: { ...data, status: "AWAITING_TRANSFER" },
  });
}

export async function getPendingTransferOrdersByEvent(eventId: string) {
  return await prisma.order.findMany({
    where: { eventId, status: "AWAITING_TRANSFER" },
    include: {
      ticketType: true,
      paymentMethod: true,
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function markOrderAsCustomized(
  orderId: string,
  guestData: {
    name: string;
    lastName: string;
    dni: string;
    email: string;
  },
) {
  return await prisma.order.update({
    where: { id: orderId },
    data: {
      name: guestData.name,
      lastName: guestData.lastName,
      dni: guestData.dni,
      email: guestData.email,
      customizedAt: new Date(),
    },
  });
}
