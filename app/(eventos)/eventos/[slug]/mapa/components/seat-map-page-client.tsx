"use client";

import { useRouter } from "next/navigation";
import type { PublicSeatMap } from "@/types/seat";
import { SeatMap } from "@/components/seat-map/seat-map";

interface SeatMapPageClientProps {
  map: PublicSeatMap;
  eventSlug: string;
}

export function SeatMapPageClient({ map, eventSlug }: SeatMapPageClientProps) {
  const router = useRouter();

  // TODO(seat-map redesign): the event page does not read these params yet and
  // no order is created with seatId — see plans/seat-map-buyer-rethink.md §4.
  function handleSeatConfirmed(seatCode: string, ticketTypeId: string) {
    router.push(
      `/eventos/${eventSlug}?seatCode=${encodeURIComponent(seatCode)}&ticketTypeId=${encodeURIComponent(ticketTypeId)}`
    );
  }

  const hasSeats = map.elements.some((e) => e.seats.length > 0);
  if (!hasSeats) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>Este evento no tiene asientos disponibles para elegir.</p>
      </div>
    );
  }

  return <SeatMap map={map} onSeatConfirmed={handleSeatConfirmed} />;
}
