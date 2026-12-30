/**
 * Price of an order, computed on the SERVER (online checkout and box office).
 * The client's numbers are display only: never store a total sent by the
 * browser. Pure function, no imports, so it can be unit tested and reused.
 *
 *   subtotal       = unit price × quantity (0 if the ticket type is free)
 *   discount       = subtotal × discount% / 100
 *   service charge = (subtotal − discount) × service charge% / 100
 *   total          = subtotal − discount + service charge
 */
export type OrderPricing = {
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount: number;
  totalPrice: number;
};

export function priceOrder(input: {
  unitPrice: number;
  isFree: boolean;
  quantity: number;
  discountPercent: number;
  serviceChargeRate: number;
}): OrderPricing {
  const unitPrice = input.isFree ? 0 : input.unitPrice;
  const subtotal = unitPrice * input.quantity;
  const discountAmount = input.discountPercent
    ? (subtotal * input.discountPercent) / 100
    : 0;
  const afterDiscount = subtotal - discountAmount;
  const serviceChargeAmount = input.serviceChargeRate
    ? (afterDiscount * input.serviceChargeRate) / 100
    : 0;
  return {
    subtotal,
    discountAmount,
    serviceChargeAmount,
    totalPrice: afterDiscount + serviceChargeAmount,
  };
}

/**
 * A discount code covers this many units per purchase. Enforced on the server
 * (createSecureOrder, createCashOrder); the sale forms only mirror it. It used
 * to be UI-only, so a crafted request got the discount on 10 units.
 */
export const MAX_UNITS_WITH_DISCOUNT_CODE = 1;

export const DISCOUNT_CODE_UNITS_MESSAGE =
  "Con un código de descuento se puede comprar 1 entrada por compra.";

/** Discount % of a code if it can be applied right now, else 0. */
export function activeDiscountPercent(
  code: { status: string; expiresAt: Date | null; discount: number | null } | null,
  now: Date = new Date(),
): number {
  if (!code || code.status !== "ACTIVE") return 0;
  if (code.expiresAt && code.expiresAt <= now) return 0;
  return code.discount ?? 0;
}
