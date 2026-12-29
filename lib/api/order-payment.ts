import { prisma } from "../prisma";
import * as Eventos from "./eventos";
import * as Orders from "./orders";
import * as Seats from "./seats";
import * as TicketOrders from "./ticket-orders";
import {
  sendTicketConfirmationEmail,
  type QrTicketEmailData,
} from "@/emails/send";
import type { DatesType, TicketOrderType } from "@/types/tickets";

/**
 * Marcado de órdenes como pagadas + emisión de entradas.
 *
 * Vive fuera de `lib/actions.ts` a propósito: todo lo exportado desde un
 * módulo "use server" es un endpoint que el browser puede invocar, y esto
 * emite entradas sin cobrar. Solo lo llaman el webhook de MercadoPago y las
 * server actions que ya validaron el pago (entrada gratis, transferencia
 * confirmada por la productora).
 */

export type MpPaymentData = {
  mpPaymentId: string;
  mpDateApproved: Date | null;
  mpPaymentMethodId: string | null;
  mpPaymentTypeId: string | null;
  mpInstallments: number | null;
  mpAuthorizationCode: string | null;
};

type CreatedTicket = Awaited<
  ReturnType<typeof TicketOrders.createTicketOrder>
>[number];

async function sendTicketConfirmation(tickets: CreatedTicket[]) {
  if (tickets.length === 0) return;
  const eventData = await Eventos.getEventById(tickets[0].eventId);

  const qrTickets: QrTicketEmailData[] = tickets.map((ticket) => ({
    code: ticket.code ?? 0,
    ticketId: ticket.id,
    date: ticket.date,
    ticketType: { title: ticket.ticketType?.title ?? "" },
  }));

  await sendTicketConfirmationEmail({
    recipientEmail: tickets[0].email ?? "",
    eventTitle: eventData?.title ?? "",
    eventLocation: eventData?.venue ?? eventData?.city ?? "",
    eventAddress: eventData?.address ?? "",
    tickets: qrTickets,
  });
}

/**
 * Crea las entradas, manda el mail con los QR y marca el tipo de entrada como
 * SOLDOUT si se agotó.
 */
export async function issueTickets(tickets: TicketOrderType[]) {
  const created = await TicketOrders.createTicketOrder(tickets);
  if (created.length === 0) return created;

  await sendTicketConfirmation(created);

  const ticketTypeId = created[0].ticketTypeId;
  const capacity = created[0].ticketType?.quantity;
  if (ticketTypeId && capacity !== undefined) {
    const stats = await Eventos.getStats({ ticketTypeId });
    if (stats.totalSold >= capacity) {
      await prisma.ticketType.update({
        where: { id: ticketTypeId },
        data: { status: "SOLDOUT" },
      });
    }
  }
  return created;
}

/**
 * Pasa la orden a PAID (si estaba PENDING o AWAITING_TRANSFER) y emite las
 * entradas. Idempotente: si la orden ya fue procesada, no hace nada.
 */
export async function markOrderAsPaid(orderId: string, mpData?: MpPaymentData) {
  // Check-and-update atómico: evita entradas duplicadas por reintentos del
  // webhook o doble click en "confirmar transferencia".
  const updated = await prisma.order.updateMany({
    where: { id: orderId, status: { in: ["PENDING", "AWAITING_TRANSFER"] } },
    data: {
      status: "PAID",
      ...(mpData && {
        mpPaymentId: mpData.mpPaymentId,
        mpDateApproved: mpData.mpDateApproved,
        mpPaymentMethodId: mpData.mpPaymentMethodId,
        mpPaymentTypeId: mpData.mpPaymentTypeId,
        mpInstallments: mpData.mpInstallments,
        mpAuthorizationCode: mpData.mpAuthorizationCode,
      }),
    },
  });

  if (updated.count === 0) return;

  const order = await Orders.getOrderById(orderId);
  if (!order) return;

  const dates: DatesType[] = JSON.parse(order.ticketType.dates!);
  const is2x1 = order.ticketType.buyGet === 2;
  const quantity = is2x1 ? order.quantity * 2 : order.quantity;

  const ticketsData: TicketOrderType[] = [];
  dates.forEach((dateObj) => {
    for (let i = 0; i < quantity; i++) {
      ticketsData.push({
        name: order.name!,
        lastName: order.lastName!,
        dni: order.dni!,
        email: order.email!,
        base64Qr: "code",
        date: new Date(dateObj.date),
        orderId,
        ticketTypeId: order.ticketTypeId,
        eventId: order.event.id,
        status: "NOT_VALIDATED",
        isInvitation: false,
      });
    }
  });

  const created = await issueTickets(ticketsData);

  // Compra con asiento: marcar el asiento vendido y vincularlo a la primera entrada
  if (order.seatId && created.length > 0) {
    await Seats.sellSeat(order.seatId, created[0].id);
  }
}
