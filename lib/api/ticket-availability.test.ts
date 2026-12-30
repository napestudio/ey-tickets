import { describe, expect, it, vi } from "vitest";

vi.mock("../prisma", () => ({ prisma: {} }));

import { ORDER_PAYMENT_WINDOW_MS } from "../constants";
import { committedOrdersWhere, noRoomMessage, paymentWindowStart } from "./ticket-availability";

describe("committedOrdersWhere", () => {
  const now = new Date("2027-01-10T12:00:00Z");

  it("paid and awaiting-transfer orders always hold units", () => {
    const where = committedOrdersWhere(now);
    expect(where.OR).toContainEqual({ status: { in: ["PAID", "AWAITING_TRANSFER"] } });
  });

  it("a pending checkout holds units only inside the payment window", () => {
    const where = committedOrdersWhere(now);
    const windowStart = new Date(now.getTime() - ORDER_PAYMENT_WINDOW_MS);
    expect(where.OR).toContainEqual({ status: "PENDING", createdAt: { gt: windowStart } });
    expect(paymentWindowStart(now)).toEqual(windowStart);
  });
});

describe("noRoomMessage", () => {
  it("tells the buyer how many are left", () => {
    expect(noRoomMessage(0)).toBe("Se agotaron las entradas de este tipo.");
    expect(noRoomMessage(1)).toBe("Solo queda 1 entrada de este tipo.");
    expect(noRoomMessage(4)).toBe("Solo quedan 4 entradas de este tipo.");
  });
});
