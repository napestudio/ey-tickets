"use client";

import { useSyncExternalStore } from "react";

function subscribeToSecondTicks(onTick: () => void) {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}

const readOnServer = () => null;

/**
 * Whole seconds left until `deadline` (never below 0), updated every second.
 *
 * Returns `null` when there is no deadline, and during the server render /
 * hydration: "now" only exists on the client, so callers render a placeholder
 * for `null` instead of a server/client mismatch.
 */
export function useSecondsUntil(
  deadline: Date | string | number | null | undefined,
): number | null {
  const deadlineMs = deadline == null ? null : new Date(deadline).getTime();

  return useSyncExternalStore(
    subscribeToSecondTicks,
    () =>
      deadlineMs === null
        ? null
        : Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000)),
    readOnServer,
  );
}
