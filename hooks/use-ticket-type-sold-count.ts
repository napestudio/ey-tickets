"use client";

import useSWR, { mutate } from "swr";
import { getTicketTypeSoldCountAction } from "@/lib/actions";

/**
 * The key carries the ticketTypeId (the resource), never a producer/user id:
 * the action resolves the producer from the session and checks ownership.
 */
export const ticketTypeSoldCountKey = (ticketTypeId: string) =>
  ["ticket-type-sold-count", ticketTypeId] as const;

type TicketTypeSoldCountKey = ReturnType<typeof ticketTypeSoldCountKey>;

/**
 * Sold count of a ticket type. Sales arrive from outside this screen
 * (MercadoPago webhook, other sellers), so it polls plus revalidates on
 * focus/reconnect.
 */
export function useTicketTypeSoldCount(ticketTypeId: string | undefined) {
  const { data } = useSWR(
    ticketTypeId ? ticketTypeSoldCountKey(ticketTypeId) : null,
    ([, id]: TicketTypeSoldCountKey) => getTicketTypeSoldCountAction(id),
    {
      refreshInterval: 30_000,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
    },
  );

  return { soldCount: data ?? null };
}

export function refreshTicketTypeSoldCount(ticketTypeId: string) {
  return mutate(ticketTypeSoldCountKey(ticketTypeId));
}
