import { beforeEach, describe, expect, it, vi } from "vitest";

const headerValues = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => headerValues.get(name) ?? null }),
}));
vi.mock("../prisma", () => ({ prisma: {} }));

import { getCheckoutClientHash, hashCheckoutClient } from "./checkout-limits";

describe("hashCheckoutClient", () => {
  it("is stable, depends on the secret and never contains the IP", () => {
    const a = hashCheckoutClient("200.1.2.3", "s1");
    expect(a).toBe(hashCheckoutClient("200.1.2.3", "s1"));
    expect(a).not.toBe(hashCheckoutClient("200.1.2.3", "s2"));
    expect(a).not.toBe(hashCheckoutClient("200.1.2.4", "s1"));
    expect(a).not.toContain("200.1.2.3");
  });
});

describe("getCheckoutClientHash", () => {
  beforeEach(() => headerValues.clear());

  it("uses x-real-ip, else the first x-forwarded-for entry", async () => {
    headerValues.set("x-forwarded-for", "200.1.2.3, 10.0.0.1");
    const fromForwarded = await getCheckoutClientHash();
    headerValues.set("x-real-ip", "200.1.2.3");
    expect(await getCheckoutClientHash()).toBe(fromForwarded);
  });

  it("is null when the client IP is unknown (no limit applies)", async () => {
    expect(await getCheckoutClientHash()).toBeNull();
  });
});
