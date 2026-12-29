import Box from "@/components/dashboard/box";
import PaymentMethodsTable from "@/components/dashboard/payment-methods-table";
import { getMyPaymentMethods, getUsersByType } from "@/lib/actions";
import { isMercadoPagoOAuthEnabled } from "@/lib/api/mercadopago-config";
import { Session } from "next-auth";

export default async function PaymentMethodsLoader({
  eventId,
  producerId,
}: {
  eventId?: string;
  producerId: string;
  session: Session;
}) {
  const sellers = await getUsersByType(producerId, "SELLER");

  // Admins ven todos los de la productora; el resto, los que crearon (lo resuelve la action)
  const methods = await getMyPaymentMethods();

  // Exclude CASH (Punto de Venta) from the payment methods page — managed separately
  const filtered = eventId
    ? (methods ?? [])
    : (methods ?? []).filter((m) => m.type !== "CASH");

  if (!filtered.length) {
    return <Box>No hay Métodos de Pago creados</Box>;
  }

  const needsLinking = filtered.some(
    (m) =>
      m.type === "DIGITAL" &&
      (m.mercadoPagoLinkState === "unlinked" ||
        m.mercadoPagoLinkState === "needs_reconnect"),
  );

  return (
    <div className="space-y-4">
      {needsLinking && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {isMercadoPagoOAuthEnabled()
            ? "Tenés métodos de MercadoPago sin vincular o que requieren reconexión: mientras tanto MercadoPago no aparece como medio de pago en esos eventos. Editá el método y tocá \"Vincular cuenta\"."
            : "Tenés métodos de MercadoPago que requieren reconexión: mientras tanto MercadoPago no aparece como medio de pago en esos eventos."}
        </div>
      )}
      <PaymentMethodsTable
        methods={filtered}
        eventId={eventId}
        sellers={sellers}
      />
    </div>
  );
}
