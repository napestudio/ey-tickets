import { describe, expect, it } from "vitest";
import { mapMembershipToToken, type SessionMembership } from "./session-membership";

const base: SessionMembership = {
  isSuperAdmin: false,
  emailVerified: null,
  producerId: "prod_1",
  role: "MANAGER",
  producerStatus: "ACTIVE",
};

describe("mapMembershipToToken", () => {
  it("keeps the organization role for regular members", () => {
    expect(mapMembershipToToken(base)).toEqual({
      producerId: "prod_1",
      producerStatus: "ACTIVE",
      role: "MANAGER",
      emailVerified: null,
    });
  });

  it("maps isSuperAdmin to role SUPERADMIN regardless of membership", () => {
    expect(mapMembershipToToken({ ...base, isSuperAdmin: true }).role).toBe("SUPERADMIN");
    expect(
      mapMembershipToToken({ ...base, isSuperAdmin: true, role: null, producerId: null }).role,
    ).toBe("SUPERADMIN");
  });

  it("returns nulls for a user without producer membership", () => {
    const verifiedAt = new Date("2026-01-01T00:00:00Z");
    expect(
      mapMembershipToToken({
        isSuperAdmin: false,
        emailVerified: verifiedAt,
        producerId: null,
        role: null,
        producerStatus: null,
      }),
    ).toEqual({ producerId: null, producerStatus: null, role: null, emailVerified: verifiedAt });
  });
});
