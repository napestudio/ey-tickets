import Link from "next/link";

import TransferOrdersTab from "@/components/dashboard/event-details/transfer-orders-tab";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { getPendingTransferOrdersAction } from "@/lib/actions";
import { getEventHeader } from "@/lib/api/eventos";
import { ArrowLeft } from "lucide-react";

export default async function TransferenciasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // getPendingTransferOrdersAction checks that the event belongs to the user's producer.
  const [evento, orders] = await Promise.all([
    getEventHeader(id),
    getPendingTransferOrdersAction(id),
  ]);

  if (!evento) return null;

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={evento.title}
        subtitle="Transferencias pendientes de confirmación"
      />
      <Button variant="outline" size="sm" asChild>
        <Link href={`/dashboard/evento/${id}`}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver al evento
        </Link>
      </Button>
      <TransferOrdersTab eventId={id} orders={orders} />
    </div>
  );
}
