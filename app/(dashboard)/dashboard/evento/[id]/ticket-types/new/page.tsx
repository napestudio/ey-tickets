import DashboardHeader from "@/components/dashboard/dashboard-header";
import TycketTypeForm from "@/app/(dashboard)/dashboard/components/ticket-type-form/ticket-type-form";
import { Button } from "@/components/ui/button";
import { getEventById, getRemainingTicketsForEvent } from "@/lib/actions";
import { isOrgAdmin } from "@/lib/permissions";
import { getUserEventRole } from "@/lib/api/event-members";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getSession } from "@/lib/auth/get-session";
import { redirect } from "next/navigation";
import { Evento } from "@/types/event";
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
  const [session, evento] = await Promise.all([getSession(), getEventById(id)]);
  if (!session) return;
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
        evento={evento as unknown as Evento}
        remainingTickets={remainingTickets}
        redirectTo={backHref}
      />
    </div>
  );
}
