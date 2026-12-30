import Link from "next/link";
import { Evento } from "@/types/event";
import PaymentMethodsList from "../payment-methods-list";
import { Session } from "next-auth";
import AssignPaymentMethodDialog from "./assign-payment-method-dialog";
import Box from "@/components/dashboard/box";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { getMyPaymentMethods } from "@/lib/actions";
import { getSafeEventPayments } from "@/lib/api/payment-methods";
import { isOrgManager } from "@/lib/permissions";

interface PaymentMethodsTabProps {
  evento: Pick<Evento, "id" | "producerId">;
  session: Session;
}

export default async function PaymentMethodsTab({
  evento,
  session,
}: PaymentMethodsTabProps) {
  if (!evento.producerId) return null;

  // Los vendedores (SELLER) ven los métodos asignados pero no los gestionan
  const canManage =
    session.user.isSuperAdmin || isOrgManager(session.user.role);

  // Ambas queries devuelven métodos sin secretos (SafePaymentMethod)
  const [allMethods, eventPayments] = await Promise.all([
    canManage ? getMyPaymentMethods() : Promise.resolve([]),
    getSafeEventPayments(evento.id),
  ]);

  const assignedIds = new Set(eventPayments.map((ep) => ep.paymentMethodId));
  const availableMethods = allMethods ?? [];

  const hasAssigned = eventPayments.length > 0;
  const hasNoConfiguredMethods = availableMethods.length === 0;

  const digitalNotChargeable = eventPayments.some(
    (ep) =>
      ep.paymentMethod.type === "DIGITAL" &&
      ep.paymentMethod.enabled &&
      (ep.paymentMethod.mercadoPagoLinkState === "unlinked" ||
        ep.paymentMethod.mercadoPagoLinkState === "needs_reconnect"),
  );

  return (
    <div className="flex flex-col max-w-[90vw] gap-5">
      {digitalNotChargeable && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          MercadoPago no está activo para este evento: vinculá la cuenta desde{" "}
          <Link
            href="/dashboard/configuracion/metodos-de-pago"
            className="underline font-medium"
          >
            Métodos de pago
          </Link>
          . Mientras tanto, los compradores no ven MercadoPago como opción.
        </div>
      )}
      {hasAssigned ? (
        <PaymentMethodsList methods={eventPayments} readOnly={!canManage} />
      ) : (
        <Box>No hay métodos de pago asignados a este evento.</Box>
      )}
      {!canManage ? null : hasNoConfiguredMethods ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">
            No tenés métodos de pago configurados en tu cuenta.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/configuracion/metodos-de-pago">
              <Plus className="mr-2 h-4 w-4" />
              Agregar método de pago
            </Link>
          </Button>
        </div>
      ) : (
        <AssignPaymentMethodDialog
          methods={availableMethods}
          eventId={evento.id}
          assignedIds={assignedIds}
        />
      )}
    </div>
  );
}
