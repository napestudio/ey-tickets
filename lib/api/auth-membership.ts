import { prisma } from "../prisma";
import type { SessionMembership } from "@/lib/auth/session-membership";

/**
 * Loads the session membership in ONE round trip (User ⋈ producer_members ⋈
 * producers). The equivalent nested findUnique costs 3 sequential queries
 * (relationJoins is off), and this runs on every getSession() — every page,
 * server action and poll. Returns null when the user no longer exists.
 */
export async function getSessionMembership(
  userId: string,
): Promise<SessionMembership | null> {
  const rows = await prisma.$queryRaw<SessionMembership[]>`
    SELECT
      u."isSuperAdmin" AS "isSuperAdmin",
      u."emailVerified" AS "emailVerified",
      pm."producerId" AS "producerId",
      pm.role::text AS "role",
      p.status::text AS "producerStatus"
    FROM "User" u
    LEFT JOIN producer_members pm ON pm."userId" = u.id
    LEFT JOIN producers p ON p.id = pm."producerId"
    WHERE u.id = ${userId}
    LIMIT 1
  `;
  return rows[0] ?? null;
}
