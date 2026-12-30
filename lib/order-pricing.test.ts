import { describe, expect, it } from "vitest";

import { activeDiscountPercent, priceOrder } from "./order-pricing";

describe("priceOrder", () => {
  it("subtotal, discount and service charge on the discounted amount", () => {
    expect(
      priceOrder({ unitPrice: 1000, isFree: false, quantity: 3, discountPercent: 10, serviceChargeRate: 5 }),
    ).toEqual({ subtotal: 3000, discountAmount: 300, serviceChargeAmount: 135, totalPrice: 2835 });
  });

  it("a free ticket type costs 0 even with a price loaded", () => {
    expect(
      priceOrder({ unitPrice: 1000, isFree: true, quantity: 2, discountPercent: 0, serviceChargeRate: 10 }).totalPrice,
    ).toBe(0);
  });

  it("no discount and no service charge", () => {
    expect(
      priceOrder({ unitPrice: 500, isFree: false, quantity: 2, discountPercent: 0, serviceChargeRate: 0 }),
    ).toEqual({ subtotal: 1000, discountAmount: 0, serviceChargeAmount: 0, totalPrice: 1000 });
  });
});

describe("activeDiscountPercent", () => {
  const now = new Date("2027-01-10T12:00:00Z");

  it("applies an active, unexpired code", () => {
    expect(activeDiscountPercent({ status: "ACTIVE", expiresAt: new Date("2027-02-01"), discount: 20 }, now)).toBe(20);
    expect(activeDiscountPercent({ status: "ACTIVE", expiresAt: null, discount: 15 }, now)).toBe(15);
  });

  it("ignores missing, inactive or expired codes", () => {
    expect(activeDiscountPercent(null, now)).toBe(0);
    expect(activeDiscountPercent({ status: "DELETED", expiresAt: null, discount: 20 }, now)).toBe(0);
    expect(activeDiscountPercent({ status: "ACTIVE", expiresAt: new Date("2027-01-01"), discount: 20 }, now)).toBe(0);
  });
});
