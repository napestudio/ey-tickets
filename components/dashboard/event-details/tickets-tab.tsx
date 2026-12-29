import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { TicketTypeSalesStats } from "@/lib/api/ticket-types";
import { TicketType } from "@/types/tickets";
import InfoTicketTypeCard from "../info-ticket-type-card";
import Link from "next/link";
import { Ticket } from "lucide-react";

export default function TicketsTab({
  eventId,
  ticketTypes,
  salesByType,
}: {
  eventId: string;
  ticketTypes: TicketType[];
  /** Keyed by ticketTypeId (getTicketTypeSalesStats). */
  salesByType: Record<string, TicketTypeSalesStats>;
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Tipos de entrada</CardTitle>
          <CardDescription>Administra tus tickets y precios</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {ticketTypes.map((ticket) => (
            <InfoTicketTypeCard
              key={ticket.id}
              ticket={ticket}
              totalSold={(ticket.id && salesByType[ticket.id]?.totalSold) || 0}
            />
          ))}
        </CardContent>
        <CardFooter>
          <Button asChild variant="outline">
            <Link
              href={`/dashboard/evento/ticket-types/${eventId}`}
              className="flex items-center"
            >
              <Ticket className="mr-2 h-4 w-4" />
              Agregar tipo de entrada
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </>
  );
}
