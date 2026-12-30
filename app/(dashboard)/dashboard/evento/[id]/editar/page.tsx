import Link from "next/link";
import { notFound } from "next/navigation";

import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import { getEventForEdit } from "@/lib/api/eventos";
import { can } from "@/lib/permissions";
import { ArrowLeft } from "lucide-react";
import { EditEventWizard } from "@/app/(dashboard)/dashboard/components/edit-event-wizard/edit-event-wizard";

export default async function EditarEventoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // One query: the wizard fields + the producer's default state/city.
  const [session, evento] = await Promise.all([
    requireEventPageAccess(id),
    getEventForEdit(id),
  ]);

  if (!evento) notFound();

  if (!can(session.user, "events:edit")) return null;

  const { producer, ...wizardEvent } = evento;

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={evento.title}
        subtitle="Editá los datos del evento"
      />
      <Button variant="outline" size="sm" asChild>
        <Link href={`/dashboard/evento/${id}`}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver al evento
        </Link>
      </Button>
      <EditEventWizard
        evento={wizardEvent}
        producerState={producer?.state ?? undefined}
        producerCity={producer?.city ?? undefined}
      />
    </div>
  );
}
