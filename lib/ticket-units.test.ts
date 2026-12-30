import { describe, expect, it } from "vitest";

import { maxUnitsPerSale, remainingUnits } from "./ticket-units";

describe("remainingUnits", () => {
  it("is quantity minus committed units, never negative", () => {
    expect(remainingUnits({ id: "a", quantity: 10 }, { a: { count: 7 } })).toBe(3);
    expect(remainingUnits({ id: "a", quantity: 10 }, { a: { count: 12 } })).toBe(0);
    expect(remainingUnits({ id: "a", quantity: 10 }, {})).toBe(10);
    expect(remainingUnits({ id: "a", quantity: 10 }, undefined)).toBe(10);
  });

  it("does not divide by buyGet: committed is already in units", () => {
    // A 2x1 type with 4 units sold has 6 left of 10 (the forms used to show 8).
    expect(remainingUnits({ id: "a", quantity: 10 }, { a: { count: 4 } })).toBe(6);
  });
});

describe("maxUnitsPerSale", () => {
  it("caps the per-sale limit by what is left", () => {
    expect(maxUnitsPerSale({ id: "a", quantity: 10, limitPerSale: 6 }, { a: { count: 8 } })).toBe(2);
    expect(maxUnitsPerSale({ id: "a", quantity: 100, limitPerSale: 6 }, { a: { count: 8 } })).toBe(6);
  });

  it("uses the default limit when there is none", () => {
    expect(maxUnitsPerSale({ id: "a", quantity: 100, limitPerSale: null }, {})).toBe(10);
    expect(maxUnitsPerSale({ id: "a", quantity: 3, limitPerSale: 0 }, {}, Number.POSITIVE_INFINITY)).toBe(3);
  });
});
