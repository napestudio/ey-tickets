import type { AppRole, OrganizationRole } from "@/types/user";

/** Membership data the NextAuth jwt callback reloads on every session read. */
export type SessionMembership = {
  isSuperAdmin: boolean;
  emailVerified: Date | null;
  producerId: string | null;
  role: OrganizationRole | null;
  producerStatus: string | null;
};

export type MembershipTokenFields = {
  producerId: string | null;
  producerStatus: string | null;
  role: AppRole | null;
  emailVerified: Date | null;
};

/** isSuperAdmin in the DB is exposed as role "SUPERADMIN" in the token. */
export function mapMembershipToToken(
  membership: SessionMembership,
): MembershipTokenFields {
  return {
    producerId: membership.producerId,
    producerStatus: membership.producerStatus,
    role: membership.isSuperAdmin ? "SUPERADMIN" : membership.role,
    emailVerified: membership.emailVerified,
  };
}
