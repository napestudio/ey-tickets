import Link from "next/link";

import SoldTicketsTab, {
  SOLD_TICKETS_FIRST_PAGE,
} from "@/components/dashboard/event-details/sold-tickets-tab";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { getEventHeader } from "@/lib/api/eventos";
import { getSoldTicketsPaginated } from "@/lib/api/ticket-orders";
import { ArrowLeft, Landmark, XCircle } from "lucide-react";

export default async function VentasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [evento, firstPage] = await Promise.all([
    getEventHeader(id),
    getSoldTicketsPaginated(id, SOLD_TICKETS_FIRST_PAGE),
  ]);

  if (!evento) return null;

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={evento.title}
        subtitle="Entradas vendidas"
      />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href={`/dashboard/evento/${id}`}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Volver al evento
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/dashboard/evento/${id}/canceladas`}>
            <XCircle className="mr-2 h-4 w-4" />
            Ver canceladas
          </Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/dashboard/evento/${id}/transferencias`}>
            <Landmark className="mr-2 h-4 w-4" />
            Transferencias pendientes
          </Link>
        </Button>
      </div>
      <SoldTicketsTab
        eventId={evento.id}
        eventTitle={evento.title}
        eventAddress={evento.address}
        eventStatus={evento.status}
        firstPage={firstPage}
      />
    </div>
  );
}
