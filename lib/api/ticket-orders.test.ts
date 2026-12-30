import { describe, expect, it, vi } from "vitest";

vi.mock("../prisma", () => ({ prisma: {} }));
vi.mock("./eventos", () => ({ getEventHeader: vi.fn() }));

import { ticketsPerUnit } from "./ticket-orders";

describe("ticketsPerUnit", () => {
  it("is one ticket per event date", () => {
    expect(ticketsPerUnit({ dates: JSON.stringify([{ id: 1, date: "2027-01-01" }]), buyGet: null })).toBe(1);
    expect(
      ticketsPerUnit({
        dates: JSON.stringify([
          { id: 1, date: "2027-01-01" },
          { id: 2, date: "2027-01-02" },
        ]),
        buyGet: null,
      }),
    ).toBe(2);
  });

  it("doubles for 2x1", () => {
    expect(
      ticketsPerUnit({
        dates: JSON.stringify([
          { id: 1, date: "2027-01-01" },
          { id: 2, date: "2027-01-02" },
        ]),
        buyGet: 2,
      }),
    ).toBe(4);
  });

  it("falls back to one date when dates is missing or invalid", () => {
    expect(ticketsPerUnit({ dates: null, buyGet: null })).toBe(1);
    expect(ticketsPerUnit({ dates: "not json", buyGet: 2 })).toBe(2);
  });
});
