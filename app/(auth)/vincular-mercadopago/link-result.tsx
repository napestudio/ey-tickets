"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  MP_LINK_CHANNEL,
  MP_LINK_WINDOW_NAME,
  getLinkErrorMessage,
  type MercadoPagoLinkMessage,
} from "@/lib/mercadopago-link-channel";

// Whether this window was opened as the OAuth popup. Browser-only and fixed for
// the window's lifetime, so there is nothing to subscribe to.
const subscribeNoop = () => () => {};
const getIsPopup = () =>
  window.opener !== null || window.name === MP_LINK_WINDOW_NAME;
const getIsPopupOnServer = () => false;

export default function LinkResult({
  success,
  reason,
  paymentMethodId,
  flowId,
}: {
  success: boolean;
  reason: string | null;
  paymentMethodId: string | null;
  flowId: string | null;
}) {
  const isPopup = useSyncExternalStore(
    subscribeNoop,
    getIsPopup,
    getIsPopupOnServer,
  );

  useEffect(() => {
    const message: MercadoPagoLinkMessage =
      success && paymentMethodId
        ? { flowId, result: "success", paymentMethodId }
        : { flowId, result: "error", reason: reason ?? "unknown" };

    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(MP_LINK_CHANNEL);
      channel.postMessage(message);
      channel.close();
    }

    // Si nos abrieron como popup, cerrarnos solos después de un momento
    if (getIsPopup() && success) {
      const timer = window.setTimeout(() => window.close(), 1500);
      return () => window.clearTimeout(timer);
    }
  }, [success, reason, paymentMethodId, flowId]);

  return (
    <main className="min-h-svh flex items-center justify-center bg-neutral-50 p-6 font-sans">
      <div className="w-full max-w-sm rounded-lg border bg-white p-6 text-center shadow-sm space-y-4">
        {success ? (
          <CheckCircle2 className="mx-auto h-10 w-10 text-green-600" />
        ) : (
          <XCircle className="mx-auto h-10 w-10 text-red-600" />
        )}
        <h1 className="text-lg font-semibold text-neutral-900">
          {success
            ? "¡Cuenta de MercadoPago vinculada!"
            : "No se pudo vincular la cuenta"}
        </h1>
        <p className="text-sm text-neutral-600">
          {success
            ? "Ya podés cobrar con MercadoPago. Esta ventana se va a cerrar sola."
            : getLinkErrorMessage(reason)}
        </p>
        {isPopup ? (
          <Button variant="outline" onClick={() => window.close()}>
            Cerrar ventana
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link href="/dashboard/configuracion/metodos-de-pago">
              Ir a métodos de pago
            </Link>
          </Button>
        )}
      </div>
    </main>
  );
}
