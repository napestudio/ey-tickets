/**
 * What a sale form can still offer of a ticket type (client-safe, no imports).
 *
 * `committed` is what the sale pages load with getCommittedUnitsByEvent
 * (lib/api/ticket-availability.ts): units paid, awaiting transfer or in an
 * open checkout. It is measured in UNITS — the same unit as
 * TicketType.quantity and Order.quantity — so it must NOT be divided by
 * `buyGet` (a 2x1 unit gives 2 QRs but is still 1 unit). The server re-checks
 * everything on submit (reserveTicketUnits); this only shapes the UI.
 */
export type CommittedUnits = Record<string, { count?: number }>;

export function remainingUnits(
  ticket: { id?: string | null; quantity: number },
  committed: CommittedUnits | undefined,
): number {
  const used = (ticket.id && committed?.[ticket.id]?.count) || 0;
  return Math.max(0, ticket.quantity - used);
}

/** Max units one sale can take: the per-sale limit (default 10) capped by what is left. */
export function maxUnitsPerSale(
  ticket: { id?: string | null; quantity: number; limitPerSale?: number | null },
  committed: CommittedUnits | undefined,
  defaultLimit = 10,
): number {
  const limit =
    ticket.limitPerSale && ticket.limitPerSale > 0 ? ticket.limitPerSale : defaultLimit;
  return Math.min(limit, remainingUnits(ticket, committed));
}
