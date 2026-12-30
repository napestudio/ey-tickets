"use client";

import type { PublicSeat } from "@/types/seat";
import { cn } from "@/lib/utils";

export const SEAT_STATUS_COLORS: Record<string, string> = {
  AVAILABLE: "#22c55e",
  HELD: "#f59e0b",
  SOLD: "#6b7280",
  BLOCKED: "#374151",
};
export const SELECTED_SEAT_COLOR = "#3b82f6";

interface SeatMapSeatProps {
  seat: PublicSeat;
  cx: number;
  cy: number;
  size: number;
  /** Sector color, drawn as the seat outline. */
  sectorColor: string | null;
  title: string;
  isSelected: boolean;
  onSelect: (seat: PublicSeat) => void;
}

export function SeatMapSeat({
  seat,
  cx,
  cy,
  size,
  sectorColor,
  title,
  isSelected,
  onSelect,
}: SeatMapSeatProps) {
  const isClickable = seat.status === "AVAILABLE";
  const radius = size / 2;
  const fill = isSelected
    ? SELECTED_SEAT_COLOR
    : SEAT_STATUS_COLORS[seat.status] ?? SEAT_STATUS_COLORS.SOLD;
  const label = String(seat.seatNumber);
  const fontSize = label.length >= 3 ? radius * 0.7 : radius * 0.9;

  return (
    <g
      className={cn(isClickable && "cursor-pointer")}
      onClick={() => isClickable && onSelect(seat)}
      role={isClickable ? "button" : undefined}
      aria-label={title}
    >
      <title>{title}</title>
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill={fill}
        stroke={isSelected ? "#fff" : sectorColor ?? "transparent"}
        strokeWidth={isSelected ? 2 : 1.5}
        opacity={seat.status === "BLOCKED" ? 0.35 : 1}
      />
      {radius >= 8 && (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontFamily="sans-serif"
          fill="#fff"
          pointerEvents="none"
        >
          {label}
        </text>
      )}
    </g>
  );
}
