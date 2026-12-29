"use client";

import useSWR from "swr";
import { getValidatorStats } from "@/lib/actions";

type ValidatorStatsKey = readonly ["validator-stats", string, string];

/**
 * Door stats for a validator session ("Vendidas / Ingresaron / Pendientes").
 *
 * Several validator devices scan tickets for the same event at the same time,
 * so this polls (plus focus/reconnect) to show the other devices' scans too.
 * Local scans still update it instantly through the returned `mutate`.
 *
 * Unlike the dashboard summaries, the key includes eventId/sessionId: the
 * validation app has no user session — the sessionId *is* the credential, and
 * getValidatorStats checks it server-side against the eventId.
 */
export function useValidatorStats(eventId: string, sessionId: string | undefined) {
  const key: ValidatorStatsKey | null = sessionId
    ? ["validator-stats", eventId, sessionId]
    : null;

  const { data, mutate } = useSWR(
    key,
    ([, keyEventId, keySessionId]: ValidatorStatsKey) =>
      getValidatorStats(keyEventId, keySessionId),
    {
      refreshInterval: 15_000,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
    },
  );

  return { stats: data ?? null, mutate };
}
