"use client";

import useSWR, { mutate } from "swr";
import { getProducerStockAvailableAction } from "@/lib/actions";

// Data = the producer's available stock (number). The key changed when the
// data shape went from the full summary to `available` only.
export const PRODUCER_STOCK_SUMMARY_KEY = "producer-stock-available";

/**
 * Sidebar "Disponibles" widget. `initialAvailable` comes from the dashboard
 * layout (server) and is used as fallbackData, so the first render needs no
 * client round trip (revalidateOnMount: false).
 *
 * Polling/focus are only a safety net for mutations with no client to notify
 * (MercadoPago webhook, superadmin panel): every client-side mutation must
 * still call refreshProducerStockSummary() — see skill ticket-stock-flow.
 * Server actions run one at a time per tab, so a tight poll would queue in
 * front of the user's own actions.
 */
export function useProducerStockSummary(initialAvailable?: number) {
  const hasFallback = initialAvailable !== undefined;
  const { data, isLoading } = useSWR(
    PRODUCER_STOCK_SUMMARY_KEY,
    () => getProducerStockAvailableAction(),
    {
      fallbackData: initialAvailable,
      revalidateOnMount: !hasFallback,
      refreshInterval: 120_000,
      revalidateOnFocus: true,
      focusThrottleInterval: 60_000,
      revalidateOnReconnect: true,
    }
  );

  return {
    available: data ?? null,
    isLoading: isLoading && data === undefined,
  };
}

export function refreshProducerStockSummary() {
  return mutate(PRODUCER_STOCK_SUMMARY_KEY);
}
