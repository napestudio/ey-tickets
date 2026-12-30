import DashboardHeader from "@/components/dashboard/dashboard-header";
import EditTycketTypeForm from "@/app/(dashboard)/dashboard/components/edit-ticket-type-form/edit-ticket-type-form";
import { Button } from "@/components/ui/button";
import {
  getTicketTypeWithSoldCount,
  getTicketStockMovements,
} from "@/lib/actions";
import { getProducerStockSummary } from "@/lib/api/ticket-stock";
import { isOrgAdmin } from "@/lib/permissions";
import { getUserEventRole } from "@/lib/api/event-members";
import { getEventHeader } from "@/lib/api/eventos";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TicketType } from "@/types/tickets";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard | Editar tipo de entrada",
};

interface EditTicketTypePageProps {
  params: Promise<{ id: string; ticketTypeId: string }>;
}

export default async function EditTicketTypePage({
  params,
}: EditTicketTypePageProps) {
  const { id, ticketTypeId } = await params;
  // The guard and the header are cache()d (shared with the event layout).
  const [session, evento] = await Promise.all([
    requireEventPageAccess(id),
    getEventHeader(id),
  ]);
  if (!evento) notFound();

  const { role, id: userId } = session.user;
  const needsMembership = !isOrgAdmin(role) && role !== "SUPERADMIN";

  const [membership, ticketType, stockMovements, stockSummary] =
    await Promise.all([
      needsMembership ? getUserEventRole(userId, evento.id) : null,
      getTicketTypeWithSoldCount(ticketTypeId),
      getTicketStockMovements(ticketTypeId),
      getProducerStockSummary(evento.producerId),
    ]);
  if (needsMembership && !membership) redirect("/dashboard/eventos");

  if (!ticketType) redirect(`/dashboard/evento/ticket-types/${id}`);

  const backHref = `/dashboard/evento/ticket-types/${id}`;

  return (
    <div className="space-y-6 pb-8">
      <DashboardHeader
        title={`Editar ticket: ${ticketType.title}`}
        subtitle={`Evento: ${evento.title}`}
      />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href={backHref}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Volver a Tickets
          </Link>
        </Button>
      </div>
      <EditTycketTypeForm
        evento={evento}
        ticket={{
          ...ticketType,
          price: Number(ticketType.price),
          discount: ticketType.discount !== null ? Number(ticketType.discount) : null,
        } as unknown as TicketType}
        eventId={id}
        soldCount={ticketType.soldCount}
        invitationCount={ticketType.invitationCount}
        stockMovements={stockMovements}
        maxAddable={stockSummary.available}
      />
    </div>
  );
}
