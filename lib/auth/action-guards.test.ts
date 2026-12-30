import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/get-session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/api/eventos", () => ({ getEventHeader: vi.fn() }));

import { assertProducerOperational, isProducerBlocked } from "./action-guards";

describe("producer status guard", () => {
  it("blocks SUSPENDED, IN_DEBT and DELETED producers", () => {
    for (const status of ["SUSPENDED", "IN_DEBT", "DELETED"]) {
      expect(isProducerBlocked(status)).toBe(true);
      expect(() => assertProducerOperational({ isSuperAdmin: false, producerStatus: status })).toThrow();
    }
  });

  it("lets ACTIVE producers and superadmins operate", () => {
    expect(isProducerBlocked("ACTIVE")).toBe(false);
    expect(isProducerBlocked(null)).toBe(false);
    expect(() => assertProducerOperational({ isSuperAdmin: false, producerStatus: "ACTIVE" })).not.toThrow();
    expect(() => assertProducerOperational({ isSuperAdmin: true, producerStatus: "SUSPENDED" })).not.toThrow();
  });
});
