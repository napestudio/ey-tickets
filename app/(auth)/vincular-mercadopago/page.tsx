import type { Metadata } from "next";
import LinkResult from "./link-result";

export const metadata: Metadata = {
  title: "Vinculación con MercadoPago",
  robots: { index: false, follow: false },
};

/**
 * Resultado del flujo OAuth (se abre dentro del popup). Fuera del layout del
 * dashboard a propósito: es una ventana chica que se cierra sola. No muestra
 * datos sensibles, solo el resultado que manda /api/mercadopago/oauth/callback.
 */
export default async function VincularMercadoPagoPage({
  searchParams,
}: {
  searchParams: Promise<{
    result?: string;
    reason?: string;
    pm?: string;
    flow?: string;
  }>;
}) {
  const { result, reason, pm, flow } = await searchParams;
  return (
    <LinkResult
      success={result === "success" && Boolean(pm)}
      reason={reason ?? null}
      paymentMethodId={pm ?? null}
      flowId={flow ?? null}
    />
  );
}
