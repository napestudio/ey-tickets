import type { VenueElementType } from "./venue";

export type SeatStatus = "AVAILABLE" | "HELD" | "SOLD" | "BLOCKED";

/** Mirrors the Prisma `Seat` model. */
export interface Seat {
  id: string;
  eventVenueId: string;
  venueSectorId: string;
  /** The VenueElement (ROW or TABLE) this seat was generated from. */
  rowElementId: string;
  rowLabel: string;
  seatNumber: number;
  seatCode: string;
  /** null for ROW seats; N for a TABLE seat (the whole table sells N tickets). */
  tableCapacity: number | null;
  status: SeatStatus;
  heldUntil?: Date | null;
  ticketOrderId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Buyer seat map (getPublicSeatMap) ──────────────────────────────────────
// Plain, serializable data (no Date/Decimal) so the server page can pass it
// to the client renderer without JSON.parse(JSON.stringify()).

export interface PublicSeat {
  id: string;
  seatCode: string;
  seatNumber: number;
  status: SeatStatus;
  tableCapacity: number | null;
}

export interface PublicSeatMapSector {
  id: string;
  name: string;
  color: string;
  ticketTypeId: string | null;
  ticketTypeTitle: string | null;
  ticketTypePrice: number | null;
}

/**
 * Every element of the venue (rows, tables, stage, text, entrance, exit) with
 * the editor's geometry, in grid cells. ROW seats come in screen order
 * (left → right before rotation); a TABLE has a single seat (the table).
 */
export interface PublicSeatMapElement {
  id: string;
  type: VenueElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  label: string | null;
  color: string | null;
  sectorId: string | null;
  rowLabel: string | null;
  seatCount: number | null;
  seatSpacing: number;
  tableCapacity: number | null;
  seats: PublicSeat[];
}

export interface PublicSeatMap {
  sectors: PublicSeatMapSector[];
  elements: PublicSeatMapElement[];
}

export interface SeatHoldResult {
  seatId: string;
  seatCode: string;
  ticketTypeId: string;
  tableCapacity: number | null;
  heldUntil: Date;
}
