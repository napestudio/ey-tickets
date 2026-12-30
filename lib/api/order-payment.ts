import { prisma } from "../prisma";
import * as Eventos from "./eventos";
import * as Orders from "./orders";
import * as Seats from "./seats";
import * as TicketOrders from "./ticket-orders";
import { markSoldOutIfFull, paymentWindowStart } from "./ticket-availability";
import {
  sendTicketConfirmationEmail,
  type QrTicketEmailData,
} from "@/emails/send";
import type { DatesType, TicketOrderType } from "@/types/tickets";
import type { OrderStatus } from "@prisma/client";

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

  // The tickets already exist: a failed email (typo in the address, provider
  // down) must not report the sale as failed — the box office would sell
  // again, and the webhook would answer 500 for an order already PAID.
  try {
    await sendTicketConfirmation(created);
  } catch (error) {
    console.error(
      `[email] No se pudo enviar el mail de las entradas de la orden ${created[0].orderId}`,
      error,
    );
  }

  const ticketTypeId = created[0].ticketTypeId;
  if (ticketTypeId) await markSoldOutIfFull(ticketTypeId);
  return created;
}

/**
 * Pasa la orden a PAID (si estaba PENDING o AWAITING_TRANSFER; con un pago de
 * MercadoPago verificado, también si ya había vencido) y emite las entradas.
 * Idempotente: si la orden ya fue procesada, no hace nada.
 */
export async function markOrderAsPaid(orderId: string, mpData?: MpPaymentData) {
  // Its units were reserved while PENDING inside the payment window, and while
  // AWAITING_TRANSFER. An order paid after the window lost that reservation:
  // it is issued anyway (decision 2026-12-30: never charge without issuing)
  // and logged below if the ticket type ends up over its quantity. That
  // includes an order the buyer's countdown already marked EXPIRED, when the
  // webhook brings a verified approved payment (mpData).
  const before = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true, createdAt: true },
  });
  const paidAfterWindow =
    before?.status === "EXPIRED" ||
    (before?.status === "PENDING" && before.createdAt <= paymentWindowStart());
  const payableStatuses: OrderStatus[] = mpData
    ? ["PENDING", "AWAITING_TRANSFER", "EXPIRED"]
    : ["PENDING", "AWAITING_TRANSFER"];

  // Check-and-update atómico: evita entradas duplicadas por reintentos del
  // webhook o doble click en "confirmar transferencia".
  const updated = await prisma.order.updateMany({
    where: { id: orderId, status: { in: payableStatuses } },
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

  // Compra con asiento: marcar el asiento vendido y vincularlo a la primera
  // entrada. Si se pagó tarde, el hold pudo haber vencido: las entradas ya se
  // emitieron, así que se loguea en vez de cortar (el webhook reintentaría).
  if (order.seatId && created.length > 0) {
    try {
      await Seats.sellSeat(order.seatId, created[0].id);
    } catch (error) {
      console.error(`[stock] No se pudo marcar vendido el asiento de la orden ${orderId}`, error);
    }
  }

  if (paidAfterWindow) await warnIfOversold(orderId, order.ticketTypeId);
}

async function warnIfOversold(orderId: string, ticketTypeId: string) {
  const [ticketType, paid] = await Promise.all([
    prisma.ticketType.findUnique({
      where: { id: ticketTypeId },
      select: { quantity: true, title: true, eventId: true },
    }),
    prisma.order.aggregate({
      _sum: { quantity: true },
      where: { ticketTypeId, status: "PAID" },
    }),
  ]);
  const paidUnits = paid._sum.quantity ?? 0;
  if (ticketType && paidUnits > ticketType.quantity) {
    console.warn(
      `[stock] Sobreventa por pago tardío: la orden ${orderId} se pagó después de ` +
        `su ventana y "${ticketType.title}" (evento ${ticketType.eventId}) quedó en ` +
        `${paidUnits}/${ticketType.quantity} unidades pagas.`,
    );
  }
}
