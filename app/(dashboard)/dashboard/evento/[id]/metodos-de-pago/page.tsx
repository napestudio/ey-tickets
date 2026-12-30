import Link from "next/link";

import PaymentMethodsTab from "@/components/dashboard/event-details/payment-methods-tab";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import { getEventHeader } from "@/lib/api/eventos";
import { ArrowLeft } from "lucide-react";

export default async function MetodosDePagoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The guard and the header are cache()d (shared with the event layout).
  // PaymentMethodsTab loads the payment methods itself.
  const [session, evento] = await Promise.all([
    requireEventPageAccess(id),
    getEventHeader(id),
  ]);

  if (!evento) return null;

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={evento.title}
        subtitle="Métodos de pago del evento"
      />
      <Button variant="outline" size="sm" asChild>
        <Link href={`/dashboard/evento/${id}`}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver al evento
        </Link>
      </Button>
      <PaymentMethodsTab evento={evento} session={session} />
    </div>
  );
}
