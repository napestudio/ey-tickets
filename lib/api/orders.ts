import { Prisma } from "@prisma/client";
import {prisma} from "../prisma";
import { getStats } from "./eventos";
import { checkoutEventPaymentsWhere } from "./mercadopago-accounts";

export type BuyerData = {
  name: string;
  lastName: string;
  dni: string;
  email: string;
  phone: string;
};

export async function createOrder(data: Prisma.OrderUncheckedCreateInput) {
  return await prisma.order.create({
    data,
    include: {
      ticketType: true,
      event: {
        include: {
          discountCode: true,
        },
      },
    },
  });
}

export async function getOrderById(orderId: string) {
  return await prisma.order.findUnique({
    where: {
      id: orderId,
    },
    include: {
      ticketType: true,
      event: {
        include: {
          discountCode: true,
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
 * Guarda los datos del comprador en una orden que sigue PENDING.
 * Devuelve count 0 si la orden ya fue procesada/expiró.
 */
export async function saveBuyerData(
  orderId: string,
  data: BuyerData & { paymentMethodId?: string },
) {
  return await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING" },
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

export async function createInvitationOrder(data: Prisma.OrderUncheckedCreateInput) {
  return await prisma.order.create({
    data,
    include: {
      ticketType: true,
    },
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
  return await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING" },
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
