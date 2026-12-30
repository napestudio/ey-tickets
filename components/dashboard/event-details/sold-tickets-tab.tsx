import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import SoldTicketsTable from "../sold-tickets-table";
import { getSoldTicketsPaginated } from "@/lib/api/ticket-orders";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Ticket, XCircle } from "lucide-react";

type SoldTicketsPage = Awaited<ReturnType<typeof getSoldTicketsPaginated>>;

/** First page of the sold-tickets list. Loaded by the page in parallel with the header. */
export const SOLD_TICKETS_FIRST_PAGE = {
  page: 1,
  pageSize: 10,
  excludeInvitations: true,
  excludeCanceled: true,
} as const;

export default function SoldTicketsTab({
  eventId,
  eventTitle,
  eventAddress,
  eventStatus,
  firstPage,
}: {
  eventId: string;
  eventTitle: string;
  eventAddress: string;
  eventStatus: string;
  firstPage: SoldTicketsPage;
}) {
  const isCanceled = eventStatus === "CANCELED";

  return (
    <Card className="max-w-[90vw]">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Vendidas</CardTitle>
          <CardDescription>Listado de entradas vendidas</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/dashboard/evento/${eventId}/canceladas`}>
              <XCircle className="mr-2 h-4 w-4" />
              Ver canceladas
            </Link>
          </Button>
          <Button asChild size="sm" disabled={isCanceled}>
            <Link
              href={`/dashboard/evento/${eventId}/vender-entrada`}
              className={cn(isCanceled && "opacity-50 pointer-events-none")}
            >
              <Ticket className="mr-2 h-4 w-4" />
              Vender entrada
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <SoldTicketsTable
          initialTickets={firstPage.tickets}
          totalCount={firstPage.total}
          eventId={eventId}
          eventTitle={eventTitle}
          eventAddress={eventAddress}
          excludeInvitations={true}
          excludeCanceled={true}
          showInvitationsToggle={false}
        />
      </CardContent>
    </Card>
  );
}
