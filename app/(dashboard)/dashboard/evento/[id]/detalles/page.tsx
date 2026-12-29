import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import EventDetailsForm from "@/app/(dashboard)/dashboard/components/event-details-form/event-details-form";
import { getEventDetailsForEdit } from "@/lib/api/eventos";
import { requireEventPageAccess } from "@/lib/auth/page-guards";

/**
 * Category, age restriction, access restrictions, legal text, website and
 * status of an event. These fields are not part of the edit wizard
 * (Datos/Fechas/Lugar) and had no live UI before.
 */
export default async function EventDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireEventPageAccess(id, "events:edit");
  const event = await getEventDetailsForEdit(id);
  if (!event) notFound();

  return (
    <div className="space-y-6">
      <DashboardHeader title={event.title} subtitle="Detalles y estado del evento" />
      <Button variant="outline" size="sm" asChild>
        <Link href={`/dashboard/evento/${id}`}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver al evento
        </Link>
      </Button>
      <EventDetailsForm event={event} />
    </div>
  );
}
