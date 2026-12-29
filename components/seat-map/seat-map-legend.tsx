import type { PublicSeatMapSector } from "@/types/seat";
import { formatPrice } from "@/lib/utils";
import { SEAT_STATUS_COLORS, SELECTED_SEAT_COLOR } from "./seat-map-seat";

const STATUS_ITEMS = [
  { color: SEAT_STATUS_COLORS.AVAILABLE, label: "Disponible" },
  { color: SEAT_STATUS_COLORS.HELD, label: "Reservado" },
  { color: SEAT_STATUS_COLORS.SOLD, label: "Vendido" },
  { color: SELECTED_SEAT_COLOR, label: "Tu selección" },
];

export function SeatMapLegend({ sectors }: { sectors: PublicSeatMapSector[] }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-center gap-3 text-xs text-muted-foreground">
        {STATUS_ITEMS.map(({ color, label }) => (
          <div key={label} className="flex items-center gap-1.5">
            <div className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            <span>{label}</span>
          </div>
        ))}
      </div>
      {sectors.length > 0 && (
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
          {sectors.map((sector) => (
            <div key={sector.id} className="flex items-center gap-2">
              <div
                className="h-3 w-3 shrink-0 rounded-full border-2"
                style={{ borderColor: sector.color }}
              />
              <span className="font-medium">{sector.name}</span>
              {sector.ticketTypePrice != null ? (
                <span className="text-muted-foreground">
                  {formatPrice(sector.ticketTypePrice)}
                </span>
              ) : (
                <span className="text-muted-foreground">Sin precio asignado</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
