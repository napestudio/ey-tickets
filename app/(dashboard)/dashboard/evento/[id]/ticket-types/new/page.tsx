import DashboardHeader from "@/components/dashboard/dashboard-header";
import TycketTypeForm from "@/app/(dashboard)/dashboard/components/ticket-type-form/ticket-type-form";
import { Button } from "@/components/ui/button";
import { getRemainingTicketsForEvent } from "@/lib/actions";
import { isOrgAdmin } from "@/lib/permissions";
import { getUserEventRole } from "@/lib/api/event-members";
import { getEventHeader } from "@/lib/api/eventos";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard | Nuevo tipo de entrada",
};

interface NewTicketTypePageProps {
  params: Promise<{ id: string }>;
}

export default async function NewTicketTypePage({
  params,
}: NewTicketTypePageProps) {
  const { id } = await params;
  // The guard and the header are cache()d (shared with the event layout).
  const [session, evento] = await Promise.all([
    requireEventPageAccess(id),
    getEventHeader(id),
  ]);
  if (!evento) return;

  const { role, id: userId } = session.user;
  const needsMembership = !isOrgAdmin(role) && role !== "SUPERADMIN";

  const [membership, remainingTickets] = await Promise.all([
    needsMembership ? getUserEventRole(userId, evento.id) : null,
    getRemainingTicketsForEvent(evento.id, evento?.producerId || ""),
  ]);
  if (needsMembership && !membership) redirect("/dashboard/eventos");

  const backHref = `/dashboard/evento/ticket-types/${id}`;

  return (
    <div className="space-y-6 pb-8">
      <DashboardHeader
        title="Nuevo tipo de entrada"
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
      <TycketTypeForm
        evento={evento}
        remainingTickets={remainingTickets}
        redirectTo={backHref}
      />
    </div>
  );
}
