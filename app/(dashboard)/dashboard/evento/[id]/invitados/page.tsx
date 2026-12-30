import Link from "next/link";

import InvitadosTab from "@/components/dashboard/event-details/invitados-tab";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import { getEventHeader } from "@/lib/api/eventos";
import { getSoldTicketsPaginated } from "@/lib/api/ticket-orders";
import { getTicketTypesForClient } from "@/lib/api/ticket-types";
import { getCommittedUnitsByEvent } from "@/lib/api/ticket-availability";
import { can } from "@/lib/permissions";
import { ArrowLeft, User, XCircle } from "lucide-react";
import { AddInvitationDialog } from "@/components/dashboard/add-invitation-dialog";

export default async function InvitadosPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lista?: string }>;
}) {
  const [{ id }, { lista }] = await Promise.all([params, searchParams]);
  const showList = lista === "1";

  // The guard and the header are cache()d (shared with the event layout).
  const [session, evento, ticketTypes, soldTickets, listData] =
    await Promise.all([
      requireEventPageAccess(id),
      getEventHeader(id),
      getTicketTypesForClient(id),
      // Committed units (the dialog used to subtract issued QRs, canceled
      // ones included, from a quantity measured in units).
      getCommittedUnitsByEvent(id),
      showList
        ? getSoldTicketsPaginated(id, {
            page: 1,
            pageSize: 10,
            onlyInvitations: true,
            excludeCanceled: true,
          })
        : Promise.resolve(null),
    ]);

  if (!evento) return null;

  const isEventOwner = can(session.user, "events:edit");

  return (
    <div className="space-y-6">
      <DashboardHeader
        title="Invitaciones"
        subtitle={`Gestión de invitaciones para ${evento.title}`}
      />
      <div className="flex items-center justify-between gap-2">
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
        </div>

        <AddInvitationDialog
          evento={{ id: evento.id, title: evento.title, ticketTypes }}
          soldTickets={soldTickets}
          isEventOwner={isEventOwner}
        >
          <Button
            size="sm"
            disabled={evento.status === "CANCELED"}
          >
            <User className="mr-2 h-4 w-4" />
            Agregar invitado
          </Button>
        </AddInvitationDialog>
      </div>
      <InvitadosTab
        evento={evento}
        initialTickets={listData?.tickets ?? null}
        totalCount={listData?.total ?? 0}
        showList={showList}
        eventId={id}
      />
    </div>
  );
}
