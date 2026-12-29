"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { getMyPaymentMethod } from "@/lib/actions";
import {
  MP_LINK_CHANNEL,
  MP_LINK_WINDOW_NAME,
  getLinkErrorMessage,
  type MercadoPagoLinkMessage,
} from "@/lib/mercadopago-link-channel";
import type { SafePaymentMethod } from "@/types/payment-method";

export type MercadoPagoLinkParams = {
  name?: string | null;
  commissionPercentage?: number | null;
  /** Id del método DIGITAL a reconectar (conserva sus eventos asignados). */
  reconnectPaymentMethodId?: string | null;
};

const POPUP_FEATURES = "popup,width=520,height=720";

function newFlowId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function buildStartUrl(params: MercadoPagoLinkParams, flowId: string) {
  const search = new URLSearchParams({ flow: flowId });
  if (params.name) search.set("name", params.name);
  if (params.commissionPercentage !== null && params.commissionPercentage !== undefined) {
    search.set("commission", String(params.commissionPercentage));
  }
  if (params.reconnectPaymentMethodId) {
    search.set("reconnect", params.reconnectPaymentMethodId);
  }
  return `/api/mercadopago/oauth/start?${search.toString()}`;
}

/**
 * Vinculación OAuth con MercadoPago en un POPUP: el dashboard (y en particular
 * el wizard de creación de eventos, cuyo estado vive solo en memoria) nunca
 * navega fuera de la página. El resultado llega por BroadcastChannel.
 */
export function useMercadoPagoLink({
  onLinked,
}: {
  onLinked: (method: SafePaymentMethod) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);
  const flowIdRef = useRef<string | null>(null);
  const onLinkedRef = useRef(onLinked);

  useEffect(() => {
    onLinkedRef.current = onLinked;
  }, [onLinked]);

  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel(MP_LINK_CHANNEL);
    channel.onmessage = async (event: MessageEvent<MercadoPagoLinkMessage>) => {
      const message = event.data;
      const current = flowIdRef.current;
      if (!current) return;
      // Solo nuestro flujo (otras pestañas pueden estar vinculando a la vez).
      // Un error sin flowId (cookie vencida) igual se muestra.
      if (message.flowId !== current && !(message.result === "error" && !message.flowId)) {
        return;
      }

      flowIdRef.current = null;
      setWaiting(false);
      setBlockedUrl(null);

      if (message.result === "error") {
        setError(getLinkErrorMessage(message.reason));
        return;
      }
      try {
        const method = await getMyPaymentMethod(message.paymentMethodId);
        if (!method) throw new Error();
        setError(null);
        onLinkedRef.current(method);
      } catch {
        setError("La cuenta se vinculó, pero no pudimos actualizar la lista. Recargá la página.");
      }
    };
    return () => channel.close();
  }, []);

  /** Llamar SINCRÓNICAMENTE desde el click (si no, el navegador bloquea el popup). */
  const start = useCallback((params: MercadoPagoLinkParams) => {
    const flowId = newFlowId();
    const url = buildStartUrl(params, flowId);
    flowIdRef.current = flowId;
    setError(null);
    setWaiting(true);

    const popup = window.open(url, MP_LINK_WINDOW_NAME, POPUP_FEATURES);
    if (!popup) {
      setBlockedUrl(url);
    } else {
      setBlockedUrl(null);
      popup.focus();
    }
  }, []);

  const cancel = useCallback(() => {
    flowIdRef.current = null;
    setWaiting(false);
    setBlockedUrl(null);
  }, []);

  return { start, cancel, waiting, error, blockedUrl };
}

type ConnectMercadoPagoButtonProps = {
  onLinked: (method: SafePaymentMethod) => void;
  /** Devuelve los parámetros del flujo, o null si hay que frenar (validación). */
  getParams?: () => MercadoPagoLinkParams | null;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  disabled?: boolean;
};

export function ConnectMercadoPagoButton({
  onLinked,
  getParams,
  label = "Vincular con MercadoPago",
  variant,
  size,
  className,
  disabled,
}: ConnectMercadoPagoButtonProps) {
  const { start, cancel, waiting, error, blockedUrl } = useMercadoPagoLink({
    onLinked,
  });

  return (
    <div className="flex flex-col items-stretch gap-2">
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        disabled={disabled}
        onClick={() => {
          const params = getParams ? getParams() : {};
          if (params) start(params);
        }}
      >
        {waiting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {waiting ? "Esperando a MercadoPago..." : label}
      </Button>

      {waiting && (
        <p className="text-xs text-muted-foreground">
          {blockedUrl ? (
            <>
              Tu navegador bloqueó la ventana.{" "}
              <a
                href={blockedUrl}
                target="_blank"
                rel="noopener"
                className="underline"
              >
                Abrir MercadoPago en una pestaña nueva
              </a>
              .
            </>
          ) : (
            "Completá la autorización en la ventana de MercadoPago."
          )}{" "}
          <button type="button" className="underline" onClick={cancel}>
            Cancelar
          </button>
        </p>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
