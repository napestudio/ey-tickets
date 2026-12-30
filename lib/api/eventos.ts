import { cache } from "react";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { buildEventAccessFilter, SessionUser } from "../permissions";
import { checkoutEventPaymentsWhere } from "./mercadopago-accounts";

/**
 * Derives the event physical end date from the dates JSON string.
 * Returns the latest datetime found in the array.
 */
export function computeEventEndDate(datesJson: string): Date | null {
  try {
    const parsed: { id: number; date: string }[] = JSON.parse(datesJson);
    if (!parsed.length) return null;
    return new Date(Math.max(...parsed.map((d) => new Date(d.date).getTime())));
  } catch {
    return null;
  }
}

/**
 * Retorna los eventos accesibles para un usuario según su rol.
 * OWNER/ADMIN: todos los eventos de la productora.
 * MANAGER/SELLER: solo eventos donde son EventMember explícito.
 * SUPERADMIN: todos los eventos del sistema.
 */
export async function getAccessibleEvents(user: SessionUser) {
  const filter = buildEventAccessFilter(user);
  // The whole list is serialized to client components (events list, code
  // forms): select only what they render. Do not add `tickets` back — it
  // loaded every issued ticket id of every event.
  return prisma.event.findMany({
    where: {
      ...filter,
      status: { not: "DELETED" },
    },
    select: {
      id: true,
      title: true,
      slug: true,
      address: true,
      venue: true,
      city: true,
      state: true,
      dates: true,
      status: true,
      eventType: true,
      image: true,
      thumbnailImage: true,
      startDate: true,
      eventEndDate: true,
      createdAt: true,
      producerId: true,
      producer: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getEventsByProducerId(producerId: string) {
  return prisma.event.findMany({
    where: {
      producerId,
      status: { not: "DELETED" },
    },
    include: {
      producer: true,
      tickets: { select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export const getActiveEventsByProducerId = cache(async (producerId: string) => {
  return prisma.event.findMany({
    where: {
      producerId,
      status: { equals: "ACTIVE" },
      saleEndDate: { not: { lte: new Date() } },
    },
    include: { producer: true },
  });
});

export const getActiveEventsByProducerSlug = cache(async (slug: string) => {
  return prisma.event.findMany({
    where: {
      producer: { slug },
      status: { equals: "ACTIVE" },
      saleEndDate: { not: { lte: new Date() } },
    },
    include: { producer: true },
  });
});

export async function createEvent(data: Prisma.EventCreateInput) {
  return prisma.event.create({ data });
}

export async function updateEvent(
  eventId: string,
  eventData: Prisma.EventUpdateInput
) {
  return prisma.event.update({
    where: { id: eventId },
    data: eventData,
  });
}

export async function getEventTitleById(eventId: string): Promise<string | null> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { title: true },
  });
  return event?.title ?? null;
}

export const getSingleEvent = cache(async (eventId: string) => {
  return prisma.event.findUnique({
    where: { id: eventId },
    include: {
      producer: {
        select: {
          configuration: {
            select: { serviceCharge: true },
          },
        },
      },
      ticketTypes: {
        where: { status: { not: "DELETED" } },
      },
      eventPayments: {
        where: { paymentMethod: { type: "DIGITAL" } },
        include: {
          paymentMethod: {
            select: { type: true },
          },
        },
      },
      discountCode: {
        where: { status: { not: "DELETED" } },
      },
      tickets: {
        select: {
          ticketType: {
            select: { title: true, id: true },
          },
        },
      },
      // Never include validatorToken: tokens grant access to the validation app.
      // Read them only through the authorized getTokensByEvent action.
    },
  });
});
export type GetSingleEventResponse = Prisma.PromiseReturnType<
  typeof getSingleEvent
>;

export const getSingleEventBySlug = cache(async (slug: string) => {
  return prisma.event.findUnique({
    where: { slug },
    include: {
      producer: {
        select: {
          name: true,
          logo: true,
          email: true,
          configuration: {
            select: { serviceCharge: true },
          },
        },
      },
      ticketTypes: {
        where: { status: { not: "DELETED" } },
        select: {
          id: true,
          title: true,
          price: true,
          discount: true,
          limitPerSale: true,
          buyGet: true,
          status: true,
          endDate: true,
          dates: true,
          quantity: true,
          isFree: true,
        },
      },
      eventPayments: {
        // Solo métodos con los que hoy se puede cobrar (MP vinculado/activo)
        where: {
          AND: [
            { paymentMethod: { type: { in: ["DIGITAL", "TRANSFER"] } } },
            checkoutEventPaymentsWhere(),
          ],
        },
        include: {
          paymentMethod: {
            select: {
              id: true,
              type: true,
              name: true,
              cbu: true,
              alias: true,
              transferEmail: true,
              instructions: true,
            },
          },
        },
      },
      discountCode: {
        where: { status: { not: "DELETED" } },
        select: { id: true },
      },
    },
  });
});

export type GetSingleEventBySlugResponse = Prisma.PromiseReturnType<
  typeof getSingleEventBySlug
>;

export const getEventById = cache(async (eventId: string) => {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      producer: true,
      ticketTypes: {
        where: { status: { not: "DELETED" } },
      },
      eventPayments: {
        // PaymentMethod has no secrets (MP tokens live encrypted in
        // MercadoPagoAccount, never included here).
        include: { paymentMethod: true },
      },
      discountCode: {
        where: { status: { not: "DELETED" } },
      },
      // Never include validatorToken: tokens grant access to the validation app.
      // Read them only through the authorized getTokensByEvent action.
    },
  });

  if (!event) return null;

  return {
    ...event,
    ticketTypes: event.ticketTypes.map((tt) => ({
      ...tt,
      price: tt.price.toNumber(),
      discount: tt.discount?.toNumber() ?? null,
    })),
  };
});

const EVENT_HEADER_SELECT = {
  id: true,
  title: true,
  slug: true,
  address: true,
  state: true,
  city: true,
  producerId: true,
  image: true,
  imagePublicId: true,
  thumbnailImage: true,
  thumbnailImagePublicId: true,
  dates: true,
  status: true,
  eventType: true,
  venue: true,
  startDate: true,
  saleEndDate: true,
  eventEndDate: true,
  createdAt: true,
} satisfies Prisma.EventSelect;

/**
 * Lightweight event loader for dashboard page headers and the event hub:
 * scalar columns only, one query, no Decimals (no serialize() needed).
 * Use this instead of getEventById when a page only needs title/status/etc.
 * — getEventById pulls producer, ticket types, payments, codes and tokens.
 */
export const getEventHeader = cache(async (eventId: string) => {
  return prisma.event.findUnique({
    where: { id: eventId },
    select: EVENT_HEADER_SELECT,
  });
});

export type EventHeader = NonNullable<
  Prisma.PromiseReturnType<typeof getEventHeader>
>;

/** Fields edited in /dashboard/evento/[id]/detalles (no UI elsewhere). */
export async function getEventDetailsForEdit(eventId: string) {
  return prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      status: true,
      category: true,
      ageRestriction: true,
      restrictions: true,
      legalText: true,
      website: true,
    },
  });
}

export type EventDetailsForEdit = NonNullable<
  Prisma.PromiseReturnType<typeof getEventDetailsForEdit>
>;

/**
 * Loader for the edit wizard (evento/[id]/editar): the fields of its 3 steps
 * (step 1 re-sends category/restrictions/legal text/website, so they must be
 * loaded) plus the producer's state/city used as default location. One query
 * instead of getEventById + a sequential getProducerById.
 */
export async function getEventForEdit(eventId: string) {
  return prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      legalText: true,
      website: true,
      restrictions: true,
      ageRestriction: true,
      dates: true,
      saleEndDate: true,
      state: true,
      city: true,
      address: true,
      venue: true,
      producer: { select: { state: true, city: true } },
    },
  });
}

export type EventForEdit = NonNullable<
  Prisma.PromiseReturnType<typeof getEventForEdit>
>;

/** Event hub (evento/[id]) loader — same query as getEventHeader. */
export const getEventForOverview = getEventHeader;

/**
 * Loader for the dashboard sale pages (vender-entrada, venta-rapida): ticket
 * types, active discount codes and the producer's service charge. Unlike
 * getSingleEvent it does NOT load every issued ticket of the event (which
 * grew with sales) nor validator tokens. Prices are returned as numbers.
 */
export const getEventForSale = cache(async (eventId: string) => {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      status: true,
      producerId: true,
      dates: true,
      producer: {
        select: { email: true, configuration: { select: { serviceCharge: true } } },
      },
      ticketTypes: { where: { status: { not: "DELETED" } } },
      discountCode: { where: { status: { not: "DELETED" } } },
    },
  });

  if (!event) return null;

  return {
    ...event,
    ticketTypes: event.ticketTypes.map((tt) => ({
      ...tt,
      price: tt.price.toNumber(),
      discount: tt.discount?.toNumber() ?? null,
    })),
  };
});

export async function getStats({
  ticketTypeId,
  eventId,
}: {
  ticketTypeId?: string;
  eventId?: string;
}) {
  if (!ticketTypeId && !eventId) {
    throw new Error("No ticketTypeId or eventId");
  }

  const where = {
    status: "PAID" as const,
    ...(ticketTypeId ? { ticketTypeId } : { eventId }),
  };

  const aggregate = await prisma.order.aggregate({
    _sum: { quantity: true, totalPrice: true },
    _max: { createdAt: true },
    where,
  });

  return {
    totalSold: aggregate._sum.quantity ?? 0,
    totalRevenue: aggregate._sum.totalPrice?.toNumber() ?? 0,
    lastSale: aggregate._max.createdAt ?? null,
  };
}

/**
 * Eventos accesibles para un SELLER/MANAGER via EventMember.
 */
/**
 * Todos los eventos activos (para páginas públicas).
 */
export async function getAllActiveEvents() {
  return prisma.event.findMany({
    where: {
      status: "ACTIVE",
      eventType: "PUBLIC",
      saleEndDate: { not: { lte: new Date() } },
    },
    include: { producer: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function getEventsByMemberId(userId: string) {
  return prisma.event.findMany({
    where: {
      status: { not: "DELETED" },
      members: { some: { userId } },
    },
    include: {
      ticketTypes: true,
      orders: true,
      producer: true,
    },
  });
}
