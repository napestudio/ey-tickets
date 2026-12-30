import { UserError } from "@/lib/user-error";
import { prisma } from "../prisma";
import { SeatPattern, SeatOrder } from "@/types/venue";
import { Prisma } from "@prisma/client";
import type {
  PublicSeat,
  PublicSeatMap,
  PublicSeatMapElement,
  PublicSeatMapSector,
} from "@/types/seat";
import { adjustTicketTypeStock } from "./ticket-types";

function generateSeatNumbers(
  start: number,
  count: number,
  pattern: SeatPattern,
  order: SeatOrder
): number[] {
  const result: number[] = [];
  let n = start;
  while (result.length < count) {
    const include =
      pattern === "ALL" ||
      (pattern === "ODD" && n % 2 !== 0) ||
      (pattern === "EVEN" && n % 2 === 0);
    if (include) result.push(n);
    n++;
  }
  return order === "DESC" ? result.reverse() : result;
}

export async function generateSeatsForEventVenue(
  eventVenueId: string,
  performedById: string,
  producerId: string
): Promise<{ created: number }> {
  const existing = await prisma.seat.count({ where: { eventVenueId } });
  if (existing > 0) {
    throw new UserError(
      "Los asientos ya fueron generados. Eliminá los existentes primero."
    );
  }

  const eventVenue = await prisma.eventVenue.findUniqueOrThrow({
    where: { id: eventVenueId },
    include: {
      mappings: true,
      venue: {
        include: {
          elements: {
            where: { type: { in: ["ROW", "TABLE"] }, sectorId: { not: null } },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  const sectorToTicket = new Map<string, string>();
  for (const m of eventVenue.mappings) {
    sectorToTicket.set(m.venueSectorId, m.ticketTypeId);
  }

  const seatData: Prisma.SeatCreateManyInput[] = [];

  for (const element of eventVenue.venue.elements) {
    if (!element.sectorId) continue;

    if (element.type === "ROW") {
      if (!element.rowLabel || !element.seatCount || element.seatCount <= 0) {
        continue;
      }

      const numbers = generateSeatNumbers(
        element.startNumber ?? 1,
        element.seatCount,
        (element.seatPattern ?? "ALL") as SeatPattern,
        (element.orderDirection ?? "ASC") as SeatOrder
      );

      for (const num of numbers) {
        seatData.push({
          eventVenueId,
          venueSectorId: element.sectorId,
          rowElementId: element.id,
          rowLabel: element.rowLabel,
          seatNumber: num,
          seatCode: `${element.rowLabel}-${num}`,
          status: "AVAILABLE",
        });
      }
    } else if (element.type === "TABLE") {
      if (!element.tableCapacity || element.tableCapacity <= 0) continue;

      const tableLabel = element.label ?? "Mesa";
      seatData.push({
        eventVenueId,
        venueSectorId: element.sectorId,
        rowElementId: element.id,
        rowLabel: tableLabel,
        seatNumber: 1,
        seatCode: tableLabel,
        tableCapacity: element.tableCapacity,
        status: "AVAILABLE",
      });
    }
  }

  await prisma.seat.createMany({ data: seatData });

  // Sync TicketType.quantity per sector
  const sectorIds = [
    ...new Set(
      eventVenue.venue.elements
        .filter((e) => e.sectorId)
        .map((e) => e.sectorId!)
    ),
  ];
  for (const sectorId of sectorIds) {
    const ticketTypeId = sectorToTicket.get(sectorId);
    if (!ticketTypeId) continue;
    // Units, not seats: a ROW seat is 1 unit and a TABLE is `tableCapacity`
    // units — the quantity its order carries (createSecureOrder). Counting one
    // per table let a single table sell out the whole sector.
    const [rowSeats, tables] = await Promise.all([
      prisma.seat.count({
        where: { eventVenueId, venueSectorId: sectorId, tableCapacity: null },
      }),
      prisma.seat.aggregate({
        _sum: { tableCapacity: true },
        where: { eventVenueId, venueSectorId: sectorId, tableCapacity: { not: null } },
      }),
    ]);
    const count = rowSeats + (tables._sum.tableCapacity ?? 0);
    const current = await prisma.ticketType.findUniqueOrThrow({
      where: { id: ticketTypeId },
      select: { quantity: true },
    });
    const delta = count - current.quantity;
    if (delta !== 0) {
      await adjustTicketTypeStock(
        ticketTypeId,
        delta,
        performedById,
        producerId,
        "Generación de mapa de asientos"
      );
    }
  }

  return { created: seatData.length };
}

export async function deleteSeatsByEventVenue(
  eventVenueId: string
): Promise<void> {
  const soldExists = await prisma.seat.findFirst({
    where: { eventVenueId, status: "SOLD" },
  });
  if (soldExists) {
    throw new UserError(
      "No se pueden eliminar asientos vendidos. Cancelá las entradas primero."
    );
  }
  await prisma.seat.deleteMany({ where: { eventVenueId } });
}

/**
 * Buyer seat map: every element of the venue (so the stage, entrances and
 * exits show up too) with the editor geometry, plus sector prices. Seats are
 * grouped by the element they were generated from (`rowElementId`) — not by
 * `rowLabel`, which two rows can share — and ROW seats come in screen order.
 * Returns plain data (no Date/Decimal) for the client renderer.
 */
export async function getPublicSeatMap(eventVenueId: string): Promise<PublicSeatMap> {
  const eventVenue = await prisma.eventVenue.findUniqueOrThrow({
    where: { id: eventVenueId },
    select: {
      venue: {
        select: {
          sectors: {
            orderBy: { position: "asc" },
            select: { id: true, name: true, color: true },
          },
          elements: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              type: true,
              x: true,
              y: true,
              width: true,
              height: true,
              rotation: true,
              label: true,
              color: true,
              sectorId: true,
              rowLabel: true,
              startNumber: true,
              seatCount: true,
              seatPattern: true,
              orderDirection: true,
              seatSpacing: true,
              tableCapacity: true,
            },
          },
        },
      },
      mappings: {
        select: {
          venueSectorId: true,
          ticketType: { select: { id: true, title: true, price: true } },
        },
      },
      seats: {
        select: {
          id: true,
          rowElementId: true,
          seatCode: true,
          seatNumber: true,
          status: true,
          tableCapacity: true,
        },
      },
    },
  });

  const seatsByElement = new Map<string, PublicSeat[]>();
  for (const { rowElementId, ...seat } of eventVenue.seats) {
    const list = seatsByElement.get(rowElementId) ?? [];
    list.push(seat);
    seatsByElement.set(rowElementId, list);
  }

  const sectors: PublicSeatMapSector[] = eventVenue.venue.sectors.map((sector) => {
    const mapping = eventVenue.mappings.find((m) => m.venueSectorId === sector.id);
    return {
      id: sector.id,
      name: sector.name,
      color: sector.color,
      ticketTypeId: mapping?.ticketType.id ?? null,
      ticketTypeTitle: mapping?.ticketType.title ?? null,
      ticketTypePrice: mapping ? mapping.ticketType.price.toNumber() : null,
    };
  });

  const elements: PublicSeatMapElement[] = eventVenue.venue.elements.map((e) => {
    const seats = seatsByElement.get(e.id) ?? [];
    if (e.type === "ROW") {
      // Same order generateSeatsForEventVenue used (screen order, DESC reversed).
      const order = generateSeatNumbers(
        e.startNumber ?? 1,
        e.seatCount ?? seats.length,
        (e.seatPattern ?? "ALL") as SeatPattern,
        (e.orderDirection ?? "ASC") as SeatOrder
      );
      const position = new Map(order.map((n, i) => [n, i]));
      seats.sort(
        (a, b) =>
          (position.get(a.seatNumber) ?? Number.MAX_SAFE_INTEGER) -
            (position.get(b.seatNumber) ?? Number.MAX_SAFE_INTEGER) ||
          a.seatNumber - b.seatNumber
      );
    }
    return {
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      rotation: e.rotation ?? 0,
      label: e.label,
      color: e.color,
      sectorId: e.sectorId,
      rowLabel: e.rowLabel,
      seatCount: e.seatCount,
      seatSpacing: e.seatSpacing ?? 28,
      tableCapacity: e.tableCapacity,
      seats,
    };
  });

  return { sectors, elements };
}

export async function holdSeat(seatId: string, durationMinutes = 10) {
  const heldUntil = new Date(Date.now() + durationMinutes * 60 * 1000);

  // Atomic conditional UPDATE: only succeeds if the seat is AVAILABLE or its hold has expired.
  // This prevents the TOCTOU race condition where two concurrent requests both read
  // status=AVAILABLE and both proceed to hold the same seat.
  const result = await prisma.seat.updateMany({
    where: {
      id: seatId,
      OR: [
        { status: "AVAILABLE" },
        { status: "HELD", heldUntil: { lt: new Date() } },
      ],
    },
    data: { status: "HELD", heldUntil },
  });

  if (result.count === 0) {
    throw new UserError("El asiento no está disponible.");
  }

  return await prisma.seat.findUniqueOrThrow({ where: { id: seatId } });
}

export async function releaseSeat(seatId: string): Promise<void> {
  await prisma.seat.update({
    where: { id: seatId },
    data: { status: "AVAILABLE", heldUntil: null },
  });
}

export async function sellSeat(seatId: string, ticketOrderId: string) {
  // Atomic conditional UPDATE: only succeeds if the seat is still HELD.
  // Prevents a race where an expired hold gets overwritten by a concurrent purchase.
  const result = await prisma.seat.updateMany({
    where: { id: seatId, status: "HELD" },
    data: { status: "SOLD", ticketOrderId, heldUntil: null },
  });

  if (result.count === 0) {
    throw new UserError(
      "El asiento debe estar reservado antes de marcarlo como vendido."
    );
  }

  return await prisma.seat.findUniqueOrThrow({ where: { id: seatId } });
}

export async function releaseExpiredHolds(): Promise<number> {
  const result = await prisma.seat.updateMany({
    where: { status: "HELD", heldUntil: { lt: new Date() } },
    data: { status: "AVAILABLE", heldUntil: null },
  });
  return result.count;
}

export async function blockSeat(seatId: string) {
  return await prisma.seat.update({
    where: { id: seatId },
    data: { status: "BLOCKED" },
  });
}

export async function unblockSeat(seatId: string) {
  return await prisma.seat.update({
    where: { id: seatId },
    data: { status: "AVAILABLE" },
  });
}

export async function getSeatCountBySector(
  eventVenueId: string,
  venueSectorId: string
): Promise<number> {
  return await prisma.seat.count({ where: { eventVenueId, venueSectorId } });
}
