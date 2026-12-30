"use client";

import { useMemo } from "react";
import type { PublicSeat, PublicSeatMap } from "@/types/seat";
import { ELEMENT_COLORS, ELEMENT_DEFAULTS } from "@/types/venue";
import { formatPrice } from "@/lib/utils";
import { computeViewBox, layoutElement } from "./seat-map-geometry";
import {
  SEAT_STATUS_COLORS,
  SELECTED_SEAT_COLOR,
  SeatMapSeat,
} from "./seat-map-seat";

interface SeatMapSvgProps {
  map: PublicSeatMap;
  selectedSeatId: string | null;
  zoom: number;
  onSelectSeat: (seat: PublicSeat) => void;
}

export function SeatMapSvg({ map, selectedSeatId, zoom, onSelectSeat }: SeatMapSvgProps) {
  const layouts = useMemo(() => map.elements.map(layoutElement), [map.elements]);
  const viewBox = useMemo(
    () => computeViewBox(map.elements, layouts),
    [map.elements, layouts],
  );
  const sectorsById = useMemo(
    () => new Map(map.sectors.map((s) => [s.id, s])),
    [map.sectors],
  );

  if (map.elements.length === 0) return null;

  const seatTitle = (seat: PublicSeat, sectorId: string | null) => {
    const sector = sectorId ? sectorsById.get(sectorId) : undefined;
    const parts = [seat.seatCode];
    if (sector) parts.push(sector.name);
    if (sector?.ticketTypePrice != null) parts.push(formatPrice(sector.ticketTypePrice));
    if (seat.tableCapacity) parts.push(`${seat.tableCapacity} personas`);
    return parts.join(" · ");
  };

  return (
    <div className="overflow-auto rounded-lg bg-zinc-900">
      <svg
        viewBox={`${viewBox.minX} ${viewBox.minY} ${viewBox.width} ${viewBox.height}`}
        style={{
          display: "block",
          width: viewBox.width * zoom,
          maxWidth: zoom <= 1 ? "100%" : "none",
          height: "auto",
          margin: "0 auto",
        }}
        role="img"
        aria-label="Mapa de asientos"
      >
        {map.elements.map((element, i) => {
          const layout = layouts[i];
          const sector = element.sectorId ? sectorsById.get(element.sectorId) : undefined;
          const sectorColor = sector?.color ?? null;

          if (layout.kind === "row") {
            return (
              <g key={element.id}>
                <g transform={`rotate(${layout.rotation} ${layout.origin.x} ${layout.origin.y})`}>
                  {element.seats.map((seat, seatIndex) => (
                    <SeatMapSeat
                      key={seat.id}
                      seat={seat}
                      cx={layout.seatCenters[seatIndex].x}
                      cy={layout.seatCenters[seatIndex].y}
                      size={layout.seatSize}
                      sectorColor={sectorColor}
                      title={seatTitle(seat, element.sectorId)}
                      isSelected={selectedSeatId === seat.id}
                      onSelect={onSelectSeat}
                    />
                  ))}
                </g>
                {element.rowLabel && (
                  <text
                    x={layout.labelAnchor.x}
                    y={layout.labelAnchor.y}
                    dominantBaseline="central"
                    fontSize={12}
                    fontWeight={700}
                    fontFamily="sans-serif"
                    fill={sectorColor ?? "#d4d4d8"}
                  >
                    {element.rowLabel}
                  </text>
                )}
              </g>
            );
          }

          const rotate = `rotate(${layout.rotation} ${layout.center.x} ${layout.center.y})`;

          if (element.type === "TABLE") {
            const seat = element.seats[0];
            const isSelected = !!seat && selectedSeatId === seat.id;
            const isClickable = seat?.status === "AVAILABLE";
            const statusColor = seat
              ? isSelected
                ? SELECTED_SEAT_COLOR
                : SEAT_STATUS_COLORS[seat.status]
              : "#52525b";
            return (
              <g
                key={element.id}
                transform={rotate}
                className={isClickable ? "cursor-pointer" : undefined}
                onClick={() => seat && isClickable && onSelectSeat(seat)}
                role={isClickable ? "button" : undefined}
                aria-label={seat ? seatTitle(seat, element.sectorId) : undefined}
              >
                {seat && <title>{seatTitle(seat, element.sectorId)}</title>}
                <rect
                  x={layout.left}
                  y={layout.top}
                  width={layout.width}
                  height={layout.height}
                  rx={6}
                  fill={sectorColor ?? ELEMENT_COLORS.TABLE}
                  stroke={statusColor}
                  strokeWidth={isSelected ? 4 : 3}
                  opacity={seat?.status === "SOLD" || seat?.status === "BLOCKED" ? 0.45 : 1}
                />
                <text
                  x={layout.center.x}
                  y={layout.center.y - 6}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={11}
                  fontWeight={600}
                  fontFamily="sans-serif"
                  fill="#fff"
                  pointerEvents="none"
                >
                  {element.label ?? ELEMENT_DEFAULTS.TABLE.label}
                </text>
                <text
                  x={layout.center.x}
                  y={layout.center.y + 8}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={9}
                  fontFamily="sans-serif"
                  fill="rgba(255,255,255,0.75)"
                  pointerEvents="none"
                >
                  {(seat?.tableCapacity ?? element.tableCapacity ?? 4)} pers.
                </text>
              </g>
            );
          }

          // STAGE / TEXT / ENTRANCE / EXIT: same colors and labels as the editor.
          const color = element.color ?? ELEMENT_COLORS[element.type];
          return (
            <g key={element.id} transform={rotate}>
              <rect
                x={layout.left}
                y={layout.top}
                width={layout.width}
                height={layout.height}
                rx={4}
                fill={`${color}cc`}
              />
              <text
                x={layout.center.x}
                y={layout.center.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={12}
                fontWeight={600}
                fontFamily="sans-serif"
                fill="#fff"
              >
                {element.label ?? ELEMENT_DEFAULTS[element.type].label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
