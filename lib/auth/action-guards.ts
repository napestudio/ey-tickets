import { UserError } from "@/lib/user-error";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth/get-session";
import { getEventHeader } from "@/lib/api/eventos";
import {
  assertEventBelongsToProducer,
  can,
  isOrgAdmin,
  type Permission,
} from "@/lib/permissions";

/**
 * Authorization guards for server actions (lib/actions.ts) and pages.
 *
 * Every function exported from a `"use server"` file is a public endpoint:
 * resolve the user from the session and check that the resource belongs to
 * their producer. Never trust a producerId/userId/eventId ownership claim sent
 * by the client. This module is NOT `"use server"`, so these helpers are not
 * exposed as endpoints themselves.
 *
 * Scope note: like the existing requireEventSeller, these check producer-level
 * ownership + role permission (not per-event EventMember membership).
 */

const UNAUTHORIZED = "No autorizado.";

/**
 * Producers in these states keep a read-only dashboard: no sales, no new
 * events/ticket types/codes/etc. (decision 2026-12-30). Buying stock packages
 * and confirming transfers of purchases already made stay allowed.
 */
const BLOCKED_PRODUCER_STATUSES = new Set(["SUSPENDED", "IN_DEBT", "DELETED"]);
export const PRODUCER_BLOCKED_MESSAGE =
  "Tu productora está suspendida: el panel está en modo solo lectura. Contactá a EYTickets.";

export function isProducerBlocked(status: string | null | undefined): boolean {
  return !!status && BLOCKED_PRODUCER_STATUSES.has(status);
}

export function assertProducerOperational(user: {
  isSuperAdmin: boolean;
  producerStatus: string | null;
}): void {
  if (!user.isSuperAdmin && isProducerBlocked(user.producerStatus)) {
    throw new UserError(PRODUCER_BLOCKED_MESSAGE);
  }
}

export type AuthedSession = Session & {
  user: Session["user"] & { id: string };
};

export async function requireUser(): Promise<AuthedSession> {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError(UNAUTHORIZED);
  return session as AuthedSession;
}

export type GuardOptions = {
  /**
   * Allowed while the producer is suspended: settling sales already made
   * (confirming or canceling a bank transfer the buyer already sent). Every
   * other mutation stays blocked.
   */
  allowBlockedProducer?: boolean;
};

export async function requirePermission(
  permission: Permission,
  options: GuardOptions = {},
): Promise<AuthedSession> {
  const session = await requireUser();
  if (!can(session.user, permission)) throw new UserError(UNAUTHORIZED);
  // Anything that is not a read is a mutation: blocked for suspended producers.
  if (!permission.endsWith(":view") && !options.allowBlockedProducer) {
    assertProducerOperational(session.user);
  }
  return session;
}

/** OWNER/ADMIN of a producer (or superadmin). Returns the producer id to act on. */
export async function requireProducerAdmin(): Promise<{
  session: AuthedSession;
  producerId: string;
}> {
  const session = await requireUser();
  const { producerId, role, isSuperAdmin } = session.user;
  if (!producerId || (!isSuperAdmin && !isOrgAdmin(role))) throw new UserError(UNAUTHORIZED);
  assertProducerOperational(session.user);
  return { session, producerId };
}

/** The event exists, belongs to the user's producer and the role has `permission`. */
export async function requireEventAccess(
  eventId: string,
  permission: Permission,
  options: GuardOptions = {},
): Promise<AuthedSession> {
  const session = await requirePermission(permission, options);
  // getEventHeader is cache()d: free when the page already loaded the event.
  const event = await getEventHeader(eventId);
  if (!event) throw new UserError("Evento no encontrado");
  assertEventBelongsToProducer(event.producerId, session.user);
  return session;
}

export async function requireTicketTypeAccess(
  ticketTypeId: string,
  permission: Permission,
): Promise<{ session: AuthedSession; eventId: string }> {
  const ticketType = await prisma.ticketType.findUnique({
    where: { id: ticketTypeId },
    select: { eventId: true },
  });
  if (!ticketType) throw new UserError("Tipo de entrada no encontrado");
  const session = await requireEventAccess(ticketType.eventId, permission);
  return { session, eventId: ticketType.eventId };
}

export async function requireDiscountCodeAccess(
  discountCodeId: string,
  permission: Permission,
): Promise<{ session: AuthedSession; eventId: string }> {
  const code = await prisma.discountCode.findUnique({
    where: { id: discountCodeId },
    select: { eventId: true },
  });
  if (!code?.eventId) throw new UserError("Código no encontrado");
  const session = await requireEventAccess(code.eventId, permission);
  return { session, eventId: code.eventId };
}

/** Every ticket order id belongs to an event of the user's producer. */
export async function requireTicketOrdersAccess(
  ticketOrderIds: string[],
  permission: Permission,
): Promise<AuthedSession> {
  const session = await requirePermission(permission);
  const rows = await prisma.ticketOrder.findMany({
    where: { id: { in: ticketOrderIds } },
    select: { event: { select: { producerId: true } } },
  });
  if (rows.length !== new Set(ticketOrderIds).size) throw new UserError(UNAUTHORIZED);
  for (const row of rows) assertEventBelongsToProducer(row.event.producerId, session.user);
  return session;
}

/** The event venue belongs to `eventId`, and the event to the user's producer. */
export async function requireEventVenueAccess(
  eventVenueId: string,
  eventId: string,
  permission: Permission,
): Promise<AuthedSession> {
  const eventVenue = await prisma.eventVenue.findUnique({
    where: { id: eventVenueId },
    select: { eventId: true },
  });
  if (!eventVenue || eventVenue.eventId !== eventId) throw new UserError(UNAUTHORIZED);
  return requireEventAccess(eventId, permission);
}
