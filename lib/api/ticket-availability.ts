import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { ORDER_PAYMENT_WINDOW_MS } from "../constants";
import { UserError } from "@/lib/user-error";

/**
 * Attendee-side stock of a TicketType ("entradas"): how many UNITS can still
 * be sold. A unit is one `Order.quantity` (1 QR per event date, 2 QRs if 2x1),
 * the same unit as `TicketType.quantity`.
 *
 * A unit is COMMITTED (cannot be sold to anyone else) while its order is:
 * - PAID: sales, box office and invitations;
 * - AWAITING_TRANSFER: bank transfer waiting for the producer, held until it
 *   is confirmed or canceled;
 * - PENDING inside the payment window (ORDER_PAYMENT_WINDOW_MS, 15 min): a
 *   checkout in progress. An abandoned checkout frees itself when the window
 *   ends, with no cron: it simply stops matching committedOrdersWhere().
 *
 * Product decisions (2026-12-30): reserve during checkout; transfers hold
 * until confirmed/canceled; a payment approved AFTER the window is issued
 * anyway (never charge without issuing) and logged as oversold.
 *
 * Every path that commits units MUST call reserveTicketUnits() inside the
 * transaction that creates the order. See skill `ticket-stock-flow`.
 */

type Db = Prisma.TransactionClient;

/**
 * Options for the transactions that call reserveTicketUnits. Buyers of the
 * same ticket type queue on its row lock, and that wait counts against the
 * interactive transaction limits (Prisma defaults: maxWait 2s, timeout 5s),
 * which a burst of buyers could hit.
 */
export const RESERVATION_TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;

export function paymentWindowStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - ORDER_PAYMENT_WINDOW_MS);
}

export function committedOrdersWhere(now: Date = new Date()): Prisma.OrderWhereInput {
  return {
    OR: [
      { status: { in: ["PAID", "AWAITING_TRANSFER"] } },
      { status: "PENDING", createdAt: { gt: paymentWindowStart(now) } },
    ],
  };
}

export async function getCommittedUnits(
  db: Db,
  ticketTypeId: string,
): Promise<number> {
  const result = await db.order.aggregate({
    _sum: { quantity: true },
    where: { ticketTypeId, ...committedOrdersWhere() },
  });
  return result._sum.quantity ?? 0;
}

/**
 * Committed units per ticket type of an event, in one query. This is what the
 * sale screens (public checkout, box office, quick sale, invitations) subtract
 * from `TicketType.quantity` to show what is left.
 */
export async function getCommittedUnitsByEvent(
  eventId: string,
): Promise<Record<string, { count: number }>> {
  const rows = await prisma.order.groupBy({
    by: ["ticketTypeId"],
    where: { eventId, ...committedOrdersWhere() },
    _sum: { quantity: true },
  });
  const byType: Record<string, { count: number }> = {};
  for (const row of rows) {
    if (row.ticketTypeId) byType[row.ticketTypeId] = { count: row._sum.quantity ?? 0 };
  }
  return byType;
}

/**
 * Row lock on the ticket type (SELECT … FOR UPDATE) until the transaction
 * ends. Serializes everything that reads "what is left" and then writes:
 * reservations and stock adjustments of the same ticket type.
 */
export async function lockTicketType(tx: Db, ticketTypeId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM ticket_types WHERE id = ${ticketTypeId} FOR UPDATE`;
}

export function noRoomMessage(available: number): string {
  if (available <= 0) return "Se agotaron las entradas de este tipo.";
  if (available === 1) return "Solo queda 1 entrada de este tipo.";
  return `Solo quedan ${available} entradas de este tipo.`;
}

/**
 * Checks that `units` more fit in the ticket type, holding its row lock. Call
 * it INSIDE the transaction that then creates the order: the lock lasts until
 * that transaction commits, so the next buyer of the same type already counts
 * this order (Read Committed takes a new snapshot per statement).
 * Throws a UserError (shown to the buyer/seller) when there is no room.
 */
export async function reserveTicketUnits(
  tx: Db,
  ticketTypeId: string,
  units: number,
): Promise<{ quantity: number; committed: number; available: number }> {
  if (!Number.isInteger(units) || units < 1) {
    throw new UserError("La cantidad tiene que ser al menos 1.");
  }
  await lockTicketType(tx, ticketTypeId);
  const ticketType = await tx.ticketType.findUnique({
    where: { id: ticketTypeId },
    select: { quantity: true },
  });
  if (!ticketType) throw new UserError("Tipo de entrada no encontrado.");

  const committed = await getCommittedUnits(tx, ticketTypeId);
  const available = Math.max(0, ticketType.quantity - committed);
  if (units > available) throw new UserError(noRoomMessage(available));
  return { quantity: ticketType.quantity, committed, available };
}

/**
 * After issuing paid tickets: ACTIVE → SOLDOUT once PAID units reach the
 * quantity. Reservations do not flip the status (they may still expire);
 * reserveTicketUnits() already rejects buyers while they fill the type.
 */
export async function markSoldOutIfFull(ticketTypeId: string): Promise<void> {
  const ticketType = await prisma.ticketType.findUnique({
    where: { id: ticketTypeId },
    select: { quantity: true, status: true },
  });
  if (!ticketType || ticketType.status !== "ACTIVE") return;
  const paid = await prisma.order.aggregate({
    _sum: { quantity: true },
    where: { ticketTypeId, status: "PAID" },
  });
  if ((paid._sum.quantity ?? 0) >= ticketType.quantity) {
    await prisma.ticketType.updateMany({
      where: { id: ticketTypeId, status: "ACTIVE" },
      data: { status: "SOLDOUT" },
    });
  }
}
