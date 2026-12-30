import { notFound } from "next/navigation";
import type { Permission } from "@/lib/permissions";
import { requireEventAccess, type AuthedSession } from "./action-guards";

/**
 * Page version of requireEventAccess: renders the 404 page instead of throwing
 * when the event does not exist, belongs to another producer, or the role
 * lacks `permission`. getEventHeader/getSession are cache()d, so calling this
 * from a layout and again from the page costs no extra queries.
 */
export async function requireEventPageAccess(
  eventId: string,
  permission: Permission = "events:view",
): Promise<AuthedSession> {
  try {
    return await requireEventAccess(eventId, permission);
  } catch {
    notFound();
  }
}
