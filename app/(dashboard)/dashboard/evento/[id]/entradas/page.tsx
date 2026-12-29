import Link from "next/link";

import TicketsTab from "@/components/dashboard/event-details/tickets-tab";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { getEventHeader } from "@/lib/api/eventos";
import {
  getTicketTypeSalesStats,
  getTicketTypesByEventId,
} from "@/lib/api/ticket-types";
import { TicketType } from "@/types/tickets";
import { ArrowLeft } from "lucide-react";

export default async function EntradasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [evento, rawTicketTypes, salesByType] = await Promise.all([
    getEventHeader(id),
    getTicketTypesByEventId(id),
    getTicketTypeSalesStats(id),
  ]);

  if (!evento) return null;

  // Decimal → number before handing the rows to client components.
  const ticketTypes: TicketType[] = rawTicketTypes.map((tt) => ({
    ...tt,
    price: tt.price.toNumber(),
    discount: tt.discount?.toNumber() ?? null,
  }));

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={evento.title}
        subtitle="Tipos de entradas y stock"
      />
      <Button variant="outline" size="sm" asChild>
        <Link href={`/dashboard/evento/${id}`}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver al evento
        </Link>
      </Button>
      <TicketsTab
        eventId={evento.id}
        ticketTypes={ticketTypes}
        salesByType={salesByType}
      />
    </div>
  );
}
