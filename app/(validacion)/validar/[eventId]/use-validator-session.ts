"use client";

import { useCallback, useSyncExternalStore } from "react";

type StoredSession = {
  sessionId: string;
  expiresAt: string;
};

const getStorageKey = (eventId: string) => `validator_session_${eventId}`;

// The native "storage" event only fires in *other* tabs, so writes made from
// this tab are announced with a custom event.
const LOCAL_CHANGE_EVENT = "validator-session-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LOCAL_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LOCAL_CHANGE_EVENT, onChange);
  };
}

function readActiveSessionId(eventId: string): string | null {
  const stored = localStorage.getItem(getStorageKey(eventId));
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored) as StoredSession;
    return new Date(parsed.expiresAt) > new Date() ? parsed.sessionId : null;
  } catch {
    return null;
  }
}

const readOnServer = () => undefined;

/**
 * The validator's session for this event, shared by every component of the
 * validation page (navbar + handler), so a login or logout in one is seen by
 * the other right away.
 *
 * `sessionId` is `undefined` until the client has read localStorage (server
 * render / hydration), `null` when there is no active session.
 */
export function useValidatorSession(eventId: string) {
  const sessionId = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => readActiveSessionId(eventId),
    readOnServer,
  );

  const saveSession = useCallback(
    (session: StoredSession) => {
      localStorage.setItem(getStorageKey(eventId), JSON.stringify(session));
      window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
    },
    [eventId],
  );

  const clearSession = useCallback(() => {
    localStorage.removeItem(getStorageKey(eventId));
    window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
  }, [eventId]);

  return { sessionId, saveSession, clearSession };
}
