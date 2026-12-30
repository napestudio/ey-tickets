import { createHash } from "crypto";
import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { UserError } from "@/lib/user-error";
import { paymentWindowStart } from "./ticket-availability";

/**
 * Anti-hoarding for the PUBLIC checkout (createSecureOrder, no login).
 *
 * Since a checkout reserves its units for 15 minutes (ticket-availability.ts),
 * a script could open checkouts in a loop and keep an event "Agotado" without
 * paying. Each client (hash of its IP) can have at most
 * MAX_OPEN_CHECKOUTS_PER_CLIENT open purchases per event: PENDING inside the
 * payment window, plus bank transfers awaiting confirmation (those hold stock
 * with no expiry, so they count too).
 *
 * The IP comes from x-real-ip / x-forwarded-for. On Vercel the platform sets
 * them and does not forward values sent by the client, so they cannot be
 * spoofed; self-hosted without a proxy they could be. Mobile carriers share
 * IPs among many people (CGNAT): that is why the limit is per event and not
 * tiny. Raise it here if legit buyers hit it.
 */
export const MAX_OPEN_CHECKOUTS_PER_CLIENT = 5;

export const TOO_MANY_OPEN_CHECKOUTS_MESSAGE =
  "Tenés varias compras sin terminar para este evento. Terminá alguna o esperá unos minutos para empezar otra.";

type Db = Prisma.TransactionClient;

/** Pure part of getCheckoutClientHash (testable): never store the raw IP. */
export function hashCheckoutClient(ip: string, secret: string): string {
  return createHash("sha256").update(`${secret}:${ip}`).digest("hex");
}

/** Hash of the requesting client's IP, or null when it is unknown (no limit then). */
export async function getCheckoutClientHash(): Promise<string | null> {
  const h = await headers();
  const ip =
    h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  if (!ip) return null;
  return hashCheckoutClient(ip, process.env.NEXTAUTH_SECRET ?? "");
}

/**
 * Throws a UserError when the client already has the maximum of open
 * purchases for the event. Call it INSIDE the checkout transaction, before
 * reserving: the advisory lock (per client + event) makes concurrent requests
 * of the same client count one after the other. Lock order: this one, then the
 * ticket type's row lock (never the reverse).
 */
export async function assertCheckoutAllowed(
  tx: Db,
  eventId: string,
  clientHash: string,
): Promise<void> {
  const lockKey = `checkout:${eventId}:${clientHash}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`;
  const open = await tx.order.count({
    where: {
      eventId,
      checkoutClientHash: clientHash,
      OR: [
        { status: "AWAITING_TRANSFER" },
        { status: "PENDING", createdAt: { gt: paymentWindowStart() } },
      ],
    },
  });
  if (open >= MAX_OPEN_CHECKOUTS_PER_CLIENT) {
    throw new UserError(TOO_MANY_OPEN_CHECKOUTS_MESSAGE);
  }
}
