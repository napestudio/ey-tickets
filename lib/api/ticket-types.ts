import { UserError } from "@/lib/user-error";
import { TicketType } from "@/types/tickets";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { isAfter } from "date-fns";
import {
  getProducerStockSummary,
  withProducerStockLock,
} from "./ticket-stock";
import { getCommittedUnits, lockTicketType } from "./ticket-availability";

export async function getTicketTypesById(ticketTypeId: string) {
  return await prisma.ticketType.findUnique({
    where: {
      id: ticketTypeId,
    },
  });
}

export async function getTicketTypeWithSoldCount(ticketTypeId: string) {
  const [ticketType, soldAggregate, invitationAggregate] = await Promise.all([
    prisma.ticketType.findUnique({ where: { id: ticketTypeId } }),
    prisma.order.aggregate({
      _sum: { quantity: true },
      where: { ticketTypeId, status: "PAID", isInvitation: false },
    }),
    prisma.order.aggregate({
      _sum: { quantity: true },
      where: { ticketTypeId, status: "PAID", isInvitation: true },
    }),
  ]);
  if (!ticketType) return null;
  return {
    ...ticketType,
    soldCount: soldAggregate._sum.quantity ?? 0,
    invitationCount: invitationAggregate._sum.quantity ?? 0,
  };
}
export async function getTicketTypesByEventId(eventId: string) {
  return await prisma.ticketType.findMany({
    where: {
      eventId: eventId,
      status: {
        not: "DELETED",
      },
    },
    orderBy: {
      position: "asc",
    },
  });
}

/**
 * Same rows as getTicketTypesByEventId (not deleted, by position) with the
 * Decimal prices converted to numbers, ready to pass to client components.
 */
export async function getTicketTypesForClient(
  eventId: string,
): Promise<TicketType[]> {
  const rows = await getTicketTypesByEventId(eventId);
  return rows.map((tt) => ({
    ...tt,
    price: tt.price.toNumber(),
    discount: tt.discount?.toNumber() ?? null,
  }));
}

export type TicketTypeSalesStats = {
  totalSold: number;
  totalRevenue: number;
  lastSale: Date | null;
};

/**
 * Sales per ticket type of an event in ONE query (orders grouped by
 * ticketTypeId). Same semantics as getStats({ ticketTypeId }) — PAID orders,
 * invitations included — but without one server action round trip per card.
 */
export async function getTicketTypeSalesStats(
  eventId: string,
): Promise<Record<string, TicketTypeSalesStats>> {
  const groups = await prisma.order.groupBy({
    by: ["ticketTypeId"],
    where: { eventId, status: "PAID" },
    _sum: { quantity: true, totalPrice: true },
    _max: { createdAt: true },
  });

  return Object.fromEntries(
    groups.map((group) => [
      group.ticketTypeId,
      {
        totalSold: group._sum.quantity ?? 0,
        totalRevenue: group._sum.totalPrice?.toNumber() ?? 0,
        lastSale: group._max.createdAt ?? null,
      },
    ]),
  );
}

export async function getTicketTypesWithStatsByEventId(eventId: string) {
  return await prisma.ticketType.findMany({
    where: {
      eventId,
      status: { not: "DELETED" },
    },
    orderBy: { position: "asc" },
    include: {
      createdBy: { select: { id: true, name: true } },
    },
  });
}

export async function createTicketType(data: TicketType) {
  const { createdBy, ...createData } = data;
  return await prisma.ticketType.create({
    data: createData as Prisma.TicketTypeUncheckedCreateInput,
  });
}

export async function updateTicketType(
  ticketId: string,
  ticketData: Partial<TicketType>,
) {
  const { createdBy, id, createdAt, updatedAt, ...updateData } = ticketData;
  return await prisma.ticketType.update({
    where: { id: ticketId },
    data: updateData as Prisma.TicketTypeUncheckedUpdateInput,
  });
}

export async function updateTicketTypeWithLimit(
  ticketId: string,
  ticketData: Partial<TicketType>,
) {
  const { createdBy, id, createdAt, updatedAt, ...updateData } = ticketData;
  const quantity = ticketData.quantity;
  if (quantity === undefined) {
    return prisma.ticketType.update({
      where: { id: ticketId },
      data: updateData as Prisma.TicketTypeUncheckedUpdateInput,
    });
  }

  const owner = await prisma.ticketType.findUniqueOrThrow({
    where: { id: ticketId },
    select: { event: { select: { producerId: true } } },
  });
  const producerId = owner.event.producerId;

  // Producer pool lock, then this type's row lock (same order as
  // adjustTicketTypeStock): concurrent edits/sales cannot both pass.
  return withProducerStockLock(producerId, async (tx) => {
    await lockTicketType(tx, ticketId);
    const [current, summary, committed] = await Promise.all([
      tx.ticketType.findUniqueOrThrow({
        where: { id: ticketId },
        select: { quantity: true, status: true },
      }),
      getProducerStockSummary(producerId, tx),
      getCommittedUnits(tx, ticketId),
    ]);

    // This type's current quantity is already counted as used in the pool.
    const ownUsage = current.status === "DELETED" ? 0 : current.quantity;
    const remaining = summary.available + ownUsage;
    if (quantity > remaining) {
      throw new UserError(
        `No podés asignar ${quantity} tickets. El pool de la productora permite ${remaining} para este tipo.`,
      );
    }
    if (quantity < committed) {
      throw new UserError(
        `No podés reducir la cantidad a ${quantity}. Hay ${committed} entradas de este tipo vendidas, invitadas o en proceso de compra.`,
      );
    }

    return tx.ticketType.update({
      where: { id: ticketId },
      data: updateData as Prisma.TicketTypeUncheckedUpdateInput,
    });
  });
}

// ─── Legacy: mantenidas por compatibilidad ────────────────────────────────────

export async function getMaxTicketsPerEvent(
  producerId: string,
): Promise<number> {
  const config = await prisma.producerConfiguration.findUnique({
    where: { producerId },
    select: { maxTicketsPerEvent: true },
  });

  return config?.maxTicketsPerEvent ?? 0;
}

export async function getRemainingTicketsByProducer(producerId: string) {
  const now = new Date();

  const events = await prisma.event.findMany({
    where: { producerId },
    select: {
      saleEndDate: true,
      ticketTypes: {
        where: {
          NOT: { status: "DELETED" },
        },
        select: {
          quantity: true,
          status: true,
          orders: {
            where: { isInvitation: false },
            select: { quantity: true },
          },
        },
      },
    },
  });

  let usedTickets = 0;

  for (const event of events) {
    const isEventActive = event.saleEndDate === null || isAfter(event.saleEndDate, now);

    for (const ticket of event.ticketTypes) {
      const sold = ticket.orders.reduce(
        (acc, order) => acc + order.quantity,
        0,
      );

      if (isEventActive) {
        usedTickets += ticket.quantity;
      } else {
        usedTickets += sold;
      }
    }
  }
  const max = await getMaxTicketsPerEvent(producerId);

  return max - usedTickets;
}

// ─── Creación con validación de 3 capas ──────────────────────────────────────

export async function createTicketTypeWithLimit(
  ticket: TicketType,
  producerId: string,
  creatorUserId?: string,
) {
  // Producer pool lock: two concurrent creations cannot both read the same
  // available pool.
  return withProducerStockLock(producerId, async (tx) => {
    // 1. Validar contra el pool de la productora
    const summary = await getProducerStockSummary(producerId, tx);

    if (ticket.quantity > summary.available) {
      throw new UserError(
        `Stock insuficiente en el pool. Disponible: ${summary.available}, solicitado: ${ticket.quantity}`,
      );
    }

    // 2. Cupo del miembro (si tiene asignación personal)
    if (creatorUserId) {
      const memberAllocation = await tx.memberStockAllocation.findUnique({
        where: { userId: creatorUserId },
      });
      if (memberAllocation) {
        // Sumar tickets en eventos creados por este usuario en la misma productora
        const usedByMember = await tx.ticketType.aggregate({
          _sum: { quantity: true },
          where: {
            NOT: { status: "DELETED" },
            event: {
              producerId,
              createdById: creatorUserId,
            },
          },
        });
        const usedQuantity = usedByMember._sum.quantity ?? 0;
        const remainingForMember = memberAllocation.quantity - usedQuantity;

        if (ticket.quantity > remainingForMember) {
          throw new UserError(
            `Superaste tu cupo personal de tickets. Disponibles: ${remainingForMember}, solicitado: ${ticket.quantity}`,
          );
        }
      }
    }

    const { createdBy, ...createData } = ticket;
    return tx.ticketType.create({
      data: createData as Prisma.TicketTypeUncheckedCreateInput,
    });
  });
}

// ─── Stock movement (delta-based) ────────────────────────────────────────────

export async function adjustTicketTypeStock(
  ticketTypeId: string,
  delta: number,
  performedById: string,
  producerId: string,
  reason?: string,
): Promise<{ previousQuantity: number; newQuantity: number }> {
  // Producer pool lock first (the ceiling reads the pool), then the same row
  // lock as the sales (reserveTicketUnits): a sale and a stock reduction of
  // the same type cannot interleave.
  return withProducerStockLock(producerId, async (tx) => {
    await lockTicketType(tx, ticketTypeId);
    const current = await tx.ticketType.findUniqueOrThrow({
      where: { id: ticketTypeId },
      select: { quantity: true, eventId: true, status: true },
    });

    const previousQuantity = current.quantity;
    const newQuantity = previousQuantity + delta;

    // Floor: committed units (paid sales + invitations, transfers awaiting
    // confirmation and open checkouts) — not only PAID, or a checkout in
    // progress could be paid with no stock left.
    const committed = await getCommittedUnits(tx, ticketTypeId);

    if (newQuantity < 0) {
      throw new UserError("El stock no puede ser negativo.");
    }
    if (newQuantity < committed) {
      throw new UserError(
        `No podés reducir a ${newQuantity}. Hay ${committed} entradas de este tipo vendidas, invitadas o en proceso de compra.`,
      );
    }

    // Ceiling: only when adding — cannot exceed producer pool
    if (delta > 0) {
      const [othersUsage, memberAllocations, packages] = await Promise.all([
        tx.ticketType.aggregate({
          _sum: { quantity: true },
          where: {
            NOT: [{ status: "DELETED" }, { id: ticketTypeId }],
            event: { producerId },
          },
        }),
        tx.memberStockAllocation.aggregate({
          _sum: { quantity: true },
          where: { producerId },
        }),
        tx.stockPackage.aggregate({
          _sum: { quantity: true },
          where: { producerId, status: "ACTIVE", paymentStatus: "PAID" },
        }),
      ]);

      const remaining =
        (packages._sum.quantity ?? 0) -
        (memberAllocations._sum.quantity ?? 0) -
        (othersUsage._sum.quantity ?? 0);

      if (newQuantity > remaining) {
        throw new UserError(
          `Stock insuficiente en el pool. Podés asignar hasta ${remaining} tickets a este tipo.`,
        );
      }
    }

    // Adding stock to a sold-out type reopens it (it stayed SOLDOUT and the
    // checkout kept rejecting buyers until the status was changed by hand).
    const reopen = delta > 0 && current.status === "SOLDOUT" && newQuantity > committed;
    await tx.ticketType.update({
      where: { id: ticketTypeId },
      data: { quantity: newQuantity, ...(reopen && { status: "ACTIVE" }) },
    });

    await tx.ticketStockMovement.create({
      data: {
        ticketTypeId,
        eventId: current.eventId,
        producerId,
        performedById,
        type: delta >= 0 ? "INCREASE" : "DECREASE",
        delta,
        previousQuantity,
        newQuantity,
        reason: reason ?? null,
      },
    });

    return { previousQuantity, newQuantity };
  });
}

export async function getStockMovementsByTicketType(
  ticketTypeId: string,
  take = 100,
) {
  return prisma.ticketStockMovement.findMany({
    where: { ticketTypeId },
    orderBy: { createdAt: "desc" },
    include: { performedBy: { select: { id: true, name: true } } },
    take,
  });
}
