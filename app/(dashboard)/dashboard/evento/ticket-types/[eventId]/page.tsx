import { getTicketTypesWithStatsByEventId } from "@/lib/actions";
import { getEventHeader } from "@/lib/api/eventos";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import TicketTypesTable from "@/app/(dashboard)/dashboard/components/ticket-types-table/ticket-types-table";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Plus, Ticket } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard | Tipos de entrada",
};

export default async function TicketTypePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  await requireEventPageAccess(eventId);
  const [evento, rawTicketTypes] = await Promise.all([
    getEventHeader(eventId),
    getTicketTypesWithStatsByEventId(eventId),
  ]);

  if (!evento) notFound();

  const ticketTypes = rawTicketTypes.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    createdBy: t.createdBy ?? null,
    dates: t.dates ?? null,
    price: Number(t.price),
    isFree: t.isFree,
    eventId: t.eventId,
  }));

  return (
    <div className="space-y-6 pb-8">
      <DashboardHeader
        title="Tipos de entrada"
        subtitle={`Evento: ${evento.title}`}
      />
      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" asChild>
          <Link href={`/dashboard/evento/${eventId}`}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Volver al Evento
          </Link>
        </Button>
        <Button size="sm" asChild>
          <Link href={`/dashboard/evento/${eventId}/ticket-types/new`}>
            <Plus className="mr-2 h-4 w-4" />
            Nuevo tipo de entrada
          </Link>
        </Button>
      </div>
      <TicketTypesTable ticketTypes={ticketTypes} />
    </div>
  );
}
