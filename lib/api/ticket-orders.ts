import { TicketOrder } from "@prisma/client";
import { prisma } from "../prisma";
import { getEventHeader } from "./eventos";

type TicketOrderType = {
  id?: string;
  name: string;
  lastName: string;
  dni: string;
  email: string;
  base64Qr: string;
  date: Date;
  orderId: string;
  eventId: string;
  ticketTypeId: string;
  status: "NOT_VALIDATED" | "VALIDATED" | "CANCELED";
  isInvitation?: boolean;
};

export async function createTicketOrder(data: TicketOrderType[]) {
  const createdOrders = await prisma.$transaction(
    data.map((order) =>
      prisma.ticketOrder.create({
        data: order,
        include: {
          ticketType: {
            select: {
              title: true,
              quantity: true,
            },
          },
        },
      }),
    ),
  );
  return createdOrders;
}

export async function updateInvitationTicketOrders(
  tickets: Partial<TicketOrder>[]
): Promise<{ id: string }[]> {
  return await prisma.$transaction(
    tickets.map((t) =>
      prisma.ticketOrder.update({
        where: { id: t.id, isInvitation: true },
        data: {
          name: t.name,
          lastName: t.lastName,
          dni: t.dni,
          email: t.email,
        },
        select: { id: true },
      })
    )
  );
}

export async function getOrderTicketsByEvent(eventId: string) {
  return await prisma.ticketOrder.findMany({
    where: {
      eventId: eventId,
      order: {
        status: "PAID",
      },
    },
    orderBy: [
      {
        name: "asc",
      },
      { createdAt: "desc" },
    ],
    include: {
      order: {
        select: {
          ticketTypeId: true,
          quantity: true,
          ticketType: {
            select: {
              title: true,
            },
          },
        },
      },
    },
  });
}

/** Tickets issued per purchased unit: one per event date, doubled for 2x1. */
export function ticketsPerUnit(ticketType: { dates: string | null; buyGet: number | null }): number {
  let dates = 1;
  try {
    const parsed: unknown = ticketType.dates ? JSON.parse(ticketType.dates) : null;
    if (Array.isArray(parsed) && parsed.length > 0) dates = parsed.length;
  } catch {
    dates = 1;
  }
  return dates * (ticketType.buyGet === 2 ? 2 : 1);
}

/**
 * Cancels one issued ticket (QR) and gives back what it held:
 * - its seat goes back to AVAILABLE;
 * - Order.quantity is recomputed as the units that still have active tickets
 *   (ceil(active / ticketsPerUnit)), so the ticket type gets the place back
 *   (stock math sums Order.quantity of PAID orders);
 * - a SOLDOUT ticket type with room again goes back to ACTIVE.
 * Order.totalPrice is not touched (refunds are tracked in CanceledTicketOrder).
 */
export async function cancelTicketOrder(
  ticketOrderId: string,
  canceledById: string,
  reason: string,
  details?: string,
  refunded: boolean = false,
): Promise<{ success: boolean; error?: string }> {
  return await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticketOrder.findUnique({
      where: { id: ticketOrderId },
      select: { id: true, status: true, orderId: true, seat: { select: { id: true } } },
    });

    if (!ticket) {
      return { success: false, error: "Ticket no encontrado." };
    }

    if (ticket.status === "CANCELED") {
      return { success: false, error: "El ticket ya fue cancelado." };
    }

    await tx.ticketOrder.update({
      where: { id: ticketOrderId },
      data: { status: "CANCELED" },
    });

    await tx.canceledTicketOrder.create({
      data: {
        ticketOrderId,
        orderId: ticket.orderId,
        reason,
        details: details ?? null,
        refunded,
        canceledById,
      },
    });

    if (ticket.seat) {
      await tx.seat.update({
        where: { id: ticket.seat.id },
        data: { status: "AVAILABLE", ticketOrderId: null, heldUntil: null },
      });
    }

    const order = await tx.order.findUnique({
      where: { id: ticket.orderId },
      select: {
        quantity: true,
        ticketTypeId: true,
        ticketType: { select: { dates: true, buyGet: true, status: true, quantity: true } },
      },
    });
    if (order) {
      const activeTickets = await tx.ticketOrder.count({
        where: { orderId: ticket.orderId, status: { not: "CANCELED" } },
      });
      const remainingUnits = Math.ceil(activeTickets / ticketsPerUnit(order.ticketType));
      if (remainingUnits < order.quantity) {
        await tx.order.update({
          where: { id: ticket.orderId },
          data: { quantity: remainingUnits },
        });

        if (order.ticketType.status === "SOLDOUT") {
          const sold = await tx.order.aggregate({
            _sum: { quantity: true },
            where: { ticketTypeId: order.ticketTypeId, status: "PAID" },
          });
          if ((sold._sum.quantity ?? 0) < order.ticketType.quantity) {
            await tx.ticketType.update({
              where: { id: order.ticketTypeId },
              data: { status: "ACTIVE" },
            });
          }
        }
      }
    }

    return { success: true };
  });
}

export async function atomicValidateTicket(
  ticketId: string,
  eventId: string,
  sessionId: string
): Promise<{ success: boolean; alreadyValidated: boolean; canceled: boolean }> {
  return await prisma.$transaction(async (tx) => {
    const result = await tx.ticketOrder.updateMany({
      where: {
        id: ticketId,
        eventId: eventId,
        status: "NOT_VALIDATED",
      },
      data: {
        status: "VALIDATED",
        validatedAt: new Date(),
        validatedBy: sessionId,
      },
    });

    if (result.count === 0) {
      const ticket = await tx.ticketOrder.findUnique({
        where: { id: ticketId },
        select: { status: true },
      });
      return {
        success: false,
        alreadyValidated: ticket?.status === "VALIDATED",
        canceled: ticket?.status === "CANCELED",
      };
    }

    await tx.validationEvent.create({
      data: {
        sessionId,
        ticketOrderId: ticketId,
        eventId,
        action: "VALIDATE",
      },
    });

    await tx.validatorSession.update({
      where: { id: sessionId },
      data: { lastActivityAt: new Date() },
    });

    return { success: true, alreadyValidated: false, canceled: false };
  });
}

export async function atomicInvalidateTicket(
  ticketId: string,
  sessionId: string,
  /** Event of the validator session: tickets of other events are rejected. */
  eventId: string
): Promise<{ success: boolean }> {
  return await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticketOrder.findUnique({
      where: { id: ticketId },
      select: { eventId: true, status: true },
    });

    if (!ticket || ticket.eventId !== eventId || ticket.status !== "VALIDATED") {
      return { success: false };
    }

    await tx.ticketOrder.update({
      where: { id: ticketId },
      data: {
        status: "NOT_VALIDATED",
        validatedAt: null,
        validatedBy: null,
      },
    });

    await tx.validationEvent.create({
      data: {
        sessionId,
        ticketOrderId: ticketId,
        eventId: ticket.eventId,
        action: "INVALIDATE",
      },
    });

    await tx.validatorSession.update({
      where: { id: sessionId },
      data: { lastActivityAt: new Date() },
    });

    return { success: true };
  });
}

export async function getTicketsByTicketTypeId(ticketTypeId: string) {
  return await prisma.ticketOrder.findMany({
    where: {
      order: {
        ticketTypeId: ticketTypeId,
      },
    },
  });
}

export async function getTicketOrdersByEventId(eventId: string) {
  return await prisma.ticketOrder.findMany({
    where: {
      eventId: eventId,
      order: {
        status: "PAID",
      },
    },
    orderBy: [
      {
        name: "asc",
      },
      { createdAt: "desc" },
    ],
    include: {
      event: { select: { title: true } },
    },
  });
}

export async function getTicketOrderById(id: string) {
  return await prisma.ticketOrder.findUnique({
    where: { id },
    include: {
      order: {
        include: {
          ticketType: {
            select: {
              title: true,
            },
          },
        },
      },
      event: {
        select: {
          title: true,
          address: true,
          city: true,
          venue: true,
        },
      },
    },
  });
}

export async function getSoldTicketCountsByType(eventId: string) {
  const grouped = await prisma.ticketOrder.groupBy({
    by: ["ticketTypeId"],
    where: { eventId },
    _count: { id: true },
  });

  if (grouped.length === 0) return {};

  const ticketTypeIds = grouped
    .map((g) => g.ticketTypeId)
    .filter((id): id is string => id !== null);

  const ticketTypes = await prisma.ticketType.findMany({
    where: { id: { in: ticketTypeIds } },
    select: { id: true, title: true },
  });

  const titleMap = Object.fromEntries(ticketTypes.map((tt) => [tt.id, tt.title]));

  return Object.fromEntries(
    grouped
      .filter((g): g is typeof g & { ticketTypeId: string } => g.ticketTypeId !== null)
      .map((g) => [
        g.ticketTypeId,
        { id: g.ticketTypeId, title: titleMap[g.ticketTypeId] as string | undefined, count: g._count.id },
      ]),
  );
}

export async function getSoldTicketsPaginated(
  eventId: string,
  options: {
    page: number;
    pageSize: number;
    search?: string;
    onlyInvitations?: boolean;
    excludeInvitations?: boolean;
    excludeCanceled?: boolean;
    onlyCanceled?: boolean;
    validatedBySessionId?: string;
  },
) {
  const { page, pageSize, search, onlyInvitations, excludeInvitations, excludeCanceled, onlyCanceled, validatedBySessionId } = options;
  const skip = (page - 1) * pageSize;

  const sessionValidationMap = validatedBySessionId
    ? await prisma.validationEvent
        .findMany({
          where: { sessionId: validatedBySessionId, action: "VALIDATE" },
          select: { ticketOrderId: true, createdAt: true },
        })
        .then((events) => new Map(events.map((e) => [e.ticketOrderId, e.createdAt])))
    : undefined;

  const validatedTicketIds = sessionValidationMap
    ? Array.from(sessionValidationMap.keys())
    : undefined;

  const where = {
    eventId,
    ...(validatedTicketIds ? { id: { in: validatedTicketIds } } : {}),
    ...(onlyInvitations ? { isInvitation: true } : {}),
    ...(excludeInvitations ? { isInvitation: false } : {}),
    ...(excludeCanceled ? { status: { not: "CANCELED" as const } } : {}),
    ...(onlyCanceled ? { status: "CANCELED" as const } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { lastName: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { dni: { contains: search, mode: "insensitive" as const } },
            ...(Number.isInteger(Number(search.replace(/^0+/, "") || "0"))
              ? [{ code: { equals: Number(search.replace(/^0+/, "") || "0") } }]
              : []),
            {
              order: {
                ticketType: { title: { contains: search, mode: "insensitive" as const } },
              },
            },
          ],
        }
      : {}),
  };

  // Event and ticket types are the same for every row: load them once
  // (getEventHeader is cache()d — free when the page/guard already loaded it)
  // instead of one nested IN (...) query per relation per page.
  const [rawRows, total, eventHeader, eventTicketTypes] = await Promise.all([
    prisma.ticketOrder.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: sessionValidationMap
        ? { validatedAt: "desc" }
        : { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        lastName: true,
        dni: true,
        email: true,
        status: true,
        eventId: true,
        date: true,
        code: true,
        isInvitation: true,
        createdAt: true,
        ticketTypeId: true,
        order: {
          select: {
            email: true,
            customizationToken: true,
            customizedAt: true,
            ticketTypeId: true,
          },
        },
      },
    }),
    prisma.ticketOrder.count({ where }),
    getEventHeader(eventId),
    prisma.ticketType.findMany({
      where: { eventId },
      select: { id: true, title: true, dates: true },
    }),
  ]);

  const ticketTypesById = new Map(eventTicketTypes.map((tt) => [tt.id, tt]));
  const event = {
    title: eventHeader?.title ?? "",
    venue: eventHeader?.venue ?? null,
    address: eventHeader?.address ?? "",
  };
  // Same shape the nested selects used to return.
  const rawTickets = rawRows.map(({ ticketTypeId, order, ...ticket }) => {
    const ticketType = ticketTypeId ? ticketTypesById.get(ticketTypeId) : undefined;
    const orderTicketType = ticketTypesById.get(order.ticketTypeId);
    return {
      ...ticket,
      ticketType: ticketType ? { title: ticketType.title, dates: ticketType.dates } : null,
      order: {
        email: order.email,
        customizationToken: order.customizationToken,
        customizedAt: order.customizedAt,
        event,
        ticketType: { title: orderTicketType?.title ?? "" },
      },
    };
  });

  const tickets = sessionValidationMap
    ? rawTickets.map((t) => ({
        ...t,
        sessionValidatedAt: sessionValidationMap.get(t.id) ?? null,
      }))
    : rawTickets;

  return { tickets, total };
}

export async function getValidatorStatsByEvent(eventId: string): Promise<{ validated: number; total: number }> {
  const results = await prisma.ticketOrder.groupBy({
    by: ["status"],
    where: { eventId },
    _count: { id: true },
  });
  const validated = results.find((r) => r.status === "VALIDATED")?._count.id ?? 0;
  const total = results.reduce((sum, r) => sum + r._count.id, 0);
  return { validated, total };
}

export async function getValidatedCountBySession(sessionId: string): Promise<number> {
  return prisma.ticketOrder.count({
    where: { validatedBy: sessionId },
  });
}

export async function getAllTicketsForExport(eventId: string) {
  return prisma.ticketOrder.findMany({
    where: { eventId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      lastName: true,
      dni: true,
      email: true,
      createdAt: true,
      isInvitation: true,
      ticketType: { select: { title: true } },
    },
  });
}

export async function substractTicketQuantity(
  ticketTypeId: string,
  quantity: number,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticketType = await tx.ticketType.findUniqueOrThrow({
      where: { id: ticketTypeId },
      select: {
        quantity: true,
        eventId: true,
        event: { select: { producerId: true } },
      },
    });

    const previousQuantity = ticketType.quantity;
    const newQuantity = previousQuantity - quantity;

    if (newQuantity < 0) {
      throw new Error("Not enough tickets available");
    }

    await tx.ticketType.update({
      where: { id: ticketTypeId },
      data: { quantity: newQuantity },
    });

    await tx.ticketStockMovement.create({
      data: {
        ticketTypeId,
        eventId: ticketType.eventId,
        producerId: ticketType.event.producerId,
        performedById,
        type: "DECREASE",
        delta: -quantity,
        previousQuantity,
        newQuantity,
        reason: "Invitación",
      },
    });

    return newQuantity;
  });
}
