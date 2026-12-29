"use client";
import { useState } from "react";
import EventInfo from "./event-info";
import TokenForm from "./token-form";
import { ValidatorSessionDeviceData } from "@/types/validators";
import { useValidatorSession } from "./use-validator-session";

function collectDeviceData(): ValidatorSessionDeviceData {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    screenResolution: `${screen.width}x${screen.height}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    language: navigator.language,
  };
}

export default function ValidatorsPageHandler({
  eventId,
}: {
  eventId: string;
}) {
  const { sessionId, saveSession } = useValidatorSession(eventId);
  const [dialogError, setDialogError] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const loadValidatorByToken = async (token: string) => {
    setIsLoading(true);
    setDialogError("");

    try {
      const deviceData = collectDeviceData();
      const response = await fetch("/api/validator-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: token.toUpperCase(),
          eventId,
          deviceData,
        }),
      });

      if (!response.ok) {
        const body = (await response.json()) as { error: string };
        setDialogError(body.error ?? "Token inválido");
        return;
      }

      const { sessionId: newSessionId, expiresAt } = (await response.json()) as {
        sessionId: string;
        expiresAt: string;
      };

      saveSession({ sessionId: newSessionId, expiresAt });
    } catch {
      setDialogError("Error de conexión. Intentá nuevamente.");
    } finally {
      setIsLoading(false);
    }
  };

  // Still reading localStorage (server render / hydration).
  if (sessionId === undefined) return null;

  return (
    <>
      {!sessionId && (
        <TokenForm
          onTokenConfirm={loadValidatorByToken}
          loading={isLoading}
          errorMsg={dialogError}
          errorHandler={setDialogError}
        />
      )}
      {sessionId && <EventInfo eventId={eventId} sessionId={sessionId} />}
    </>
  );
}
