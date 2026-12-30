import Link from "next/link";

import AccionesTab from "@/components/dashboard/event-details/acciones-tab";
import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Button } from "@/components/ui/button";
import { requireEventPageAccess } from "@/lib/auth/page-guards";
import { getEventHeader } from "@/lib/api/eventos";
import { getDiscountCodesByEvent } from "@/lib/api/descuento-code";
import { ArrowLeft } from "lucide-react";

export default async function DescuentosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The guard and the header are cache()d (shared with the event layout).
  const [, evento, discountCode] = await Promise.all([
    requireEventPageAccess(id),
    getEventHeader(id),
    getDiscountCodesByEvent(id),
  ]);

  if (!evento) return null;

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={evento.title}
        subtitle="Códigos de descuento"
      />
      <Button variant="outline" size="sm" asChild>
        <Link href={`/dashboard/evento/${id}`}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Volver al evento
        </Link>
      </Button>
      <AccionesTab evento={{ id: evento.id, discountCode }} />
    </div>
  );
}
