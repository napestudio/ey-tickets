"use client";

import { Order } from "@/types/order";
import { TicketType } from "@/types/tickets";
import { formatPrice } from "@/lib/utils";

type props = {
  order?: Partial<Order> & { appliedDiscountPercent?: number | null };
  groupedEventDates: string;
  groupedTicketDates: string;
  ticketType?: Partial<TicketType> | undefined;
  serviceCharge?: number;
};

export default function OrderTotal({
  order,
  groupedEventDates,
  groupedTicketDates,
  ticketType,
  serviceCharge = 0,
}: props) {
  // Show the amounts stored on the order when it was created (the same ones
  // that get charged) instead of recomputing them here: a client-side
  // recalculation drifted from the server, e.g. a free ticket type with a
  // price loaded showed that price while the order was charged 0.
  const subtotal = order?.subtotal ?? 0;
  const discountAmount = order?.discountAmount ?? 0;
  const serviceChargeAmount = order?.serviceChargeAmount ?? 0;
  const total = order?.totalPrice ?? 0;

  // Only used for the "(N%)" label. The server sends just the % of the code
  // applied to this order (never the event's list of codes).
  const discountPercent = order?.appliedDiscountPercent ?? null;
  const hasDiscount = discountAmount > 0;

  return (
    <div className="flex flex-col gap-3 text-white w-full">
      <div className="flex items-start justify-between pb-4 border-b border-white/10">
        <div>
          <p className="font-semibold">{ticketType?.title}</p>
          {groupedTicketDates && (
            <p className="text-sm text-white/50 mt-0.5">{groupedTicketDates}</p>
          )}
        </div>
        <span className="text-sm text-white/60 font-medium shrink-0 ml-4">
          × {order?.quantity}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-sm text-white/50">
          <span>Subtotal</span>
          <span>{formatPrice(subtotal)}</span>
        </div>

        {hasDiscount && (
          <div className="flex justify-between text-sm text-ey-turquoise">
            <span>
              Descuento{discountPercent !== null && ` (${discountPercent}%)`}
            </span>
            <span>-{formatPrice(discountAmount)}</span>
          </div>
        )}

        {serviceChargeAmount > 0 && (
          <div className="flex justify-between text-sm text-white/50">
            <span>
              Costo de servicio{serviceCharge > 0 && ` (${serviceCharge}%)`}
            </span>
            <span>+{formatPrice(serviceChargeAmount)}</span>
          </div>
        )}

        <div className="flex justify-between font-bold pt-3 border-t border-white/10">
          <span className="uppercase text-sm tracking-widest">Total</span>
          <span className="text-xl">{formatPrice(total)}</span>
        </div>
      </div>
    </div>
  );
}
