"use server";

import {
  UserError,
  getActionErrorMessage,
  isUserError,
  rethrowUnlessUserError,
} from "@/lib/user-error";
import {
  DISCOUNT_CODE_UNITS_MESSAGE,
  MAX_UNITS_WITH_DISCOUNT_CODE,
  activeDiscountPercent,
  priceOrder,
} from "@/lib/order-pricing";
import {
  assertCheckoutAllowed,
  getCheckoutClientHash,
} from "@/lib/api/checkout-limits";
import {
  RESERVATION_TX_OPTIONS,
  markSoldOutIfFull,
  reserveTicketUnits,
} from "@/lib/api/ticket-availability";

import * as Eventos from "@/lib/api/eventos";
import { computeEventEndDate } from "@/lib/api/eventos";
import * as Orders from "@/lib/api/orders";
import * as TicketTypes from "@/lib/api/ticket-types";
import * as Users from "@/lib/api/users";
import * as Configuration from "@/lib/api/user-configuration";
import * as TicketOrders from "@/lib/api/ticket-orders";
import * as Code from "@/lib/api/descuento-code";
import * as ValidatorToken from "@/lib/api/validators-token";
import * as UserInvitation from "@/lib/api/user-invitations";
import * as PaymentMethod from "@/lib/api/payment-methods";
import * as TicketStock from "@/lib/api/ticket-stock";
import * as Venues from "@/lib/api/venues";
import * as Seats from "@/lib/api/seats";
import { createStockPurchasePreference } from "@/lib/api/eytickets-mercadopago";
import { getActiveFeaturedEventsForCarousel } from "@/lib/api/superadmin/featured-events";
import { getUnitPriceForQuantity } from "@/lib/ticket-stock-catalog";
import {
  updateProducer,
  updateProducerConfiguration,
} from "@/lib/api/producers";

import { EventCategory, EventStatus, EventType } from "@/types/event";
import { VenueElement, VenueSector } from "@/types/venue";
import { Product } from "@/types/product";
import { DatesType, TicketOrderType, TicketType } from "@/types/tickets";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DiscountCode } from "@/types/discount-code";
import { UserInvitation as InvitationType } from "@/types/user-invitations";
import bcrypt from "bcryptjs";
import {
  sendTicketConfirmationEmail,
  sendPasswordResetEmail,
  sendEventInvitationEmail,
  sendTransferInstructionsEmail,
  type QrTicketEmailData,
} from "@/emails/send";
import { generatePasswordResetToken } from "./tokens";
import { randomUUID } from "crypto";
import {
  getPasswordResetTokenByToken,
  removePasswordResetTokenById,
} from "./api/reset-password-token";
import { stat } from "fs";
import { getPaidOrdersDataByEvent } from "@/lib/api/orders";
import { User, OrganizationRole } from "@/types/user";
import { UserConfiguration } from "@/types/user-configuration";

import {
  uploadImage as cloudinaryUpload,
  deleteImage as cloudinaryDelete,
} from "@/lib/cloudinary-upload";
import { OrderStatus, Prisma, TicketOrder } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { serialize } from "@/lib/serialize";
import {
  assertProducerOperational,
  isProducerBlocked,
  requireDiscountCodeAccess,
  requireEventAccess,
  requireEventVenueAccess,
  requirePermission,
  requireProducerAdmin,
  requireTicketOrdersAccess,
  requireTicketTypeAccess,
  requireUser,
} from "@/lib/auth/action-guards";
import { jsPDF } from "jspdf";
import { getSession } from "@/lib/auth/get-session";
import { SITE_URL } from "@/lib/constants";
import { getOrderReference } from "@/lib/utils";
import {
  assertEventBelongsToProducer,
  can,
  isOrgAdmin,
  isOrgManager,
} from "@/lib/permissions";
import { issueTickets, markOrderAsPaid } from "@/lib/api/order-payment";
import { isMercadoPagoOAuthEnabled } from "@/lib/api/mercadopago-config";
import { unlinkMercadoPagoAccount } from "@/lib/api/mercadopago-accounts";
import {
  buyerDataSchema,
  paymentMethodInputSchema,
  pointOfSaleInputSchema,
  type BuyerDataInput,
  type PaymentMethodData,
  type PaymentMethodInput,
  type PointOfSaleInput,
} from "@/lib/validation/payment-method";
import type { SafePaymentMethod } from "@/types/payment-method";

// Type temporal
export type Evento = {
  title: string;
  slug: string;
  description: string;
  address: string;
  state?: string | null;
  city?: string | null;
  producerId: string;
  createdById?: string;
  image: string | null;
  imagePublicId?: string | null;
  thumbnailImage?: string | null;
  thumbnailImagePublicId?: string | null;
  dates: string;
  status: EventStatus;
  saleEndDate: string;
  category?: EventCategory | null;
  eventType?: EventType;
  legalText?: string | null;
  restrictions?: string[];
  venue?: string | null;
  ageRestriction?: number | null;
  website?: string | null;
};

export async function createEventAndReturnId(
  data: Evento,
): Promise<{ eventId: string }> {
  // The producer always comes from the session, never from the client payload.
  const session = await requirePermission("events:create");
  const producerId = session.user.producerId;
  if (!producerId) throw new UserError("Sin productora asignada.");
  const { producerId: _clientProducerId, ...rest } = data;
  const eventEndDate = computeEventEndDate(data.dates);
  const result = await Eventos.createEvent({
    ...rest,
    eventEndDate,
    producer: { connect: { id: producerId } },
  });

  revalidatePath("/dashboard");
  revalidatePath("/eventos");
  revalidatePath("/");

  return { eventId: result.id };
}

export async function updateEvent(data: Partial<Evento>, eventId: string) {
  await requireEventAccess(eventId, "events:edit");
  // Never let the client move the event to another producer.
  const { producerId: _producerId, ...fields } = data;
  try {
    const eventEndDate = fields.dates
      ? computeEventEndDate(fields.dates)
      : undefined;
    const result = await Eventos.updateEvent(eventId, {
      ...fields,
      ...(eventEndDate !== undefined ? { eventEndDate } : {}),
    });
    revalidatePath(`/dashboard/evento/${result.id}`, "layout");
    revalidatePath(`/eventos/${result.slug}`);
    revalidatePath("/eventos");
    revalidatePath(`/`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el evento");
  }
}

export async function cancelEvent(eventId: string) {
  await requireEventAccess(eventId, "events:edit");
  const data = { status: "CANCELED" };
  try {
    const result = await Eventos.updateEvent(eventId, data as Evento);
    revalidatePath(`/dashboard/evento/${result.id}`);
    revalidatePath(`/eventos/${result.slug}`);
    revalidatePath("/eventos");
  } catch (error) {
    rethrowUnlessUserError(error, "Error cancelando el evento");
  }
}

export async function deleteEvent(eventId: string) {
  await requireEventAccess(eventId, "events:edit");
  try {
    const data = { status: "DELETED" };
    const result = await Eventos.updateEvent(eventId, data as Evento);

    revalidatePath(`/dashboard`);
    revalidatePath("/eventos");
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el evento");
  }
}

// Para el sitio
export async function getSingleEventBySlug(slug: string) {
  const result = await Eventos.getSingleEventBySlug(slug);
  return serialize(result);
}
// Para el dashboard
export async function getEventById(eventId: string) {
  await requireEventAccess(eventId, "events:view");
  const result = await Eventos.getEventById(eventId);
  return serialize(result);
}
export async function getEventForOverview(eventId: string) {
  await requireEventAccess(eventId, "events:view");
  const result = await Eventos.getEventForOverview(eventId);
  return serialize(result);
}
async function getEventsByMemberId(userId: string) {
  const result = await Eventos.getEventsByMemberId(userId);
  return serialize(result);
}

// Internal helper, deliberately NOT exported: an exported function in this
// "use server" file is a server action anyone can call, and this one has no
// auth (it exposed sold count and revenue of any event or ticket type).
async function getStats({
  ticketTypeId,
  eventId,
}: {
  ticketTypeId?: string;
  eventId?: string;
}) {
  try {
    const result = await Eventos.getStats({ ticketTypeId, eventId });
    return serialize(result);
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo estadisticas");
  }
}

async function getOrdersByEvent(eventId: string) {
  try {
    const result = await Orders.getOrdersByEvent(eventId);
    return serialize(result);
  } catch (error) {
    rethrowUnlessUserError(error, "Error");
  }
}

async function getOrderTicketsByEvent(eventId: string) {
  try {
    const result = await TicketOrders.getOrderTicketsByEvent(eventId);
    return serialize(result);
  } catch (error) {
    rethrowUnlessUserError(error, "Error GET order tickets");
  }
}
async function getTicketOrdersByEventId(eventId: string) {
  try {
    const result = await TicketOrders.getTicketOrdersByEventId(eventId);
    const response = {
      evento: {
        title: result[0].event.title,
      },
      result,
    };
    return response;
  } catch (error) {
    rethrowUnlessUserError(error, "Error GET order tickets");
  }
}

async function getTicketTypesByEventId(eventId: string) {
  try {
    const result = await TicketTypes.getTicketTypesByEventId(eventId);
    return serialize(result);
  } catch (error) {
    rethrowUnlessUserError(error, "Error en getTicketTypesByEventId");
  }
}

export async function getTicketTypesWithStatsByEventId(eventId: string) {
  await requireEventAccess(eventId, "events:view");
  try {
    return serialize(await TicketTypes.getTicketTypesWithStatsByEventId(eventId));
  } catch (error) {
    rethrowUnlessUserError(error, "Error en getTicketTypesWithStatsByEventId");
  }
}

export async function getTicketTypeWithSoldCount(ticketTypeId: string) {
  await requireTicketTypeAccess(ticketTypeId, "events:view");
  try {
    return serialize(await TicketTypes.getTicketTypeWithSoldCount(ticketTypeId));
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo el tipo de ticket");
  }
}

async function getRemainingTicketsByProducer(producerId: string) {
  try {
    const result = await TicketTypes.getRemainingTicketsByProducer(producerId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo limite de tickets");
  }
}

export async function getRemainingTicketsForEvent(
  eventId: string,
  producerId: string,
) {
  await requireEventAccess(eventId, "events:view");
  try {
    return await TicketStock.getRemainingTicketsForEvent(eventId, producerId);
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo disponibilidad del evento");
  }
}

export async function createTicketType(data: TicketType) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  assertProducerOperational(session.user);
  const createdById = session.user.id;

  const dataWithCreator = { ...data, createdById };

  try {
    const event = await Eventos.getEventById(data.eventId);
    if (!event?.producerId) {
      throw new UserError("El evento no tiene una productora asignada.");
    }
    if (session.user.producerId !== event.producerId) {
      throw new UserError("No autorizado.");
    }
    await TicketTypes.createTicketTypeWithLimit(
      dataWithCreator,
      event.producerId,
      createdById,
    );
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando el TicketType");
  }

  revalidatePath(`/dashboard/evento/ticket-types/${data.eventId}`);
}

export async function updateTicketType(
  data: Partial<TicketType>,
  ticketId: string,
) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  assertProducerOperational(session.user);

  try {
    const current = await prisma.ticketType.findUniqueOrThrow({
      where: { id: ticketId },
      select: { eventId: true, event: { select: { producerId: true } } },
    });
    if (session.user.producerId !== current.event.producerId) {
      throw new UserError("No autorizado.");
    }

    await TicketTypes.updateTicketTypeWithLimit(ticketId, data);
    // eventId from the DB, not from `data`: callers like the entradas cards
    // only send { status } and used to revalidate /dashboard/evento/undefined.
    revalidatePath(`/dashboard/evento/${current.eventId}`, "layout");
    revalidatePath(`/dashboard/evento/ticket-types/${current.eventId}`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el tipo de ticket");
  }
}

export async function adjustTicketStock(
  ticketTypeId: string,
  delta: number,
  reason?: string,
) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  assertProducerOperational(session.user);

  const { id: performedById, producerId } = session.user;
  if (!producerId) throw new UserError("Sin productora asignada.");

  try {
    const result = await TicketTypes.adjustTicketTypeStock(
      ticketTypeId,
      delta,
      performedById,
      producerId,
      reason,
    );
    const ticketType = await TicketTypes.getTicketTypesById(ticketTypeId);
    if (ticketType) {
      revalidatePath(`/dashboard/evento/ticket-types/${ticketType.eventId}`);
      // Includes the edit page where the adjustment is made (no client-side
      // router.refresh() needed — it caused a second full render).
      revalidatePath(`/dashboard/evento/${ticketType.eventId}`, "layout");
    }
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error ajustando el stock.");
  }
}

export async function getTicketStockMovements(ticketTypeId: string) {
  await requireTicketTypeAccess(ticketTypeId, "events:view");
  return TicketTypes.getStockMovementsByTicketType(ticketTypeId);
}

export async function cancelTicketOrderAction(
  ticketOrderId: string,
  reason: string,
  details?: string,
  refunded: boolean = false,
) {
  const session = await requireTicketOrdersAccess([ticketOrderId], "events:edit");

  const result = await TicketOrders.cancelTicketOrder(
    ticketOrderId,
    session.user.id,
    reason,
    details,
    refunded,
  );

  if (!result.success) {
    throw new UserError(result.error ?? "Error al cancelar el ticket.");
  }

  revalidatePath("/dashboard");
  return result;
}

/**
 * What the box office form sends. Status, prices and payment method are NOT
 * part of it: createCashOrder resolves them on the server.
 */
export type CashOrderInput = {
  ticketTypeId: string;
  eventId: string;
  quantity: number;
  /** Discount code id picked in the form (validated against the event). */
  hasCode: boolean;
  discountCode: string | undefined;
  name?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  dni?: string;
};

export type CreateSecureOrderInput = {
  ticketTypeId: string;
  quantity: number;
  eventId: string;
  discountCode?: string;
  paymentMethodId?: string;
  seatId?: string;
};

export async function createSecureOrder(input: CreateSecureOrderInput) {
  // For seat purchases, validate the seat and determine effective quantity
  let effectiveQuantity = input.quantity;
  if (input.seatId) {
    const seat = await prisma.seat.findUnique({
      where: { id: input.seatId },
      select: { status: true, tableCapacity: true, venueSectorId: true, eventVenueId: true },
    });
    if (!seat) throw new UserError("Asiento no encontrado.");
    if (seat.status !== "HELD") throw new UserError("El asiento no está reservado. Volvé a seleccionarlo.");

    // Verify the ticketTypeId matches the sector mapping — prevents price manipulation
    const sectorMapping = await prisma.eventSectorMapping.findUnique({
      where: {
        eventVenueId_venueSectorId: {
          eventVenueId: seat.eventVenueId,
          venueSectorId: seat.venueSectorId,
        },
      },
      select: { ticketTypeId: true },
    });
    if (!sectorMapping || sectorMapping.ticketTypeId !== input.ticketTypeId) {
      throw new UserError("El tipo de ticket no corresponde al sector de este asiento.");
    }

    // TABLE: quantity = tableCapacity (whole table = N tickets); ROW: 1
    effectiveQuantity = seat.tableCapacity ?? 1;
  }

  const [ticketType, discountCodeRecord, event] = await Promise.all([
    prisma.ticketType.findUnique({
      where: { id: input.ticketTypeId },
      select: {
        id: true,
        price: true,
        discount: true,
        limitPerSale: true,
        status: true,
        endDate: true,
        eventId: true,
        isFree: true,
      },
    }),
    input.discountCode
      ? Code.getActiveDiscountCodeByString(input.discountCode, input.eventId)
      : Promise.resolve(null),
    prisma.event.findUnique({
      where: { id: input.eventId },
      select: {
        producer: {
          select: { status: true, configuration: { select: { serviceCharge: true } } },
        },
      },
    }),
  ]);

  if (isProducerBlocked(event?.producer.status)) {
    throw new UserError("Las ventas de este evento están pausadas.");
  }

  if (!ticketType) throw new UserError("Tipo de ticket no encontrado.");
  if (ticketType.eventId !== input.eventId)
    throw new UserError("El ticket no pertenece a este evento.");
  if (
    ticketType.status === "INACTIVE" ||
    ticketType.status === "DELETED" ||
    ticketType.status === "SOLDOUT"
  )
    throw new UserError("Este tipo de ticket no está disponible.");
  if (ticketType.endDate && ticketType.endDate < new Date())
    throw new UserError("Este tipo de ticket ha expirado.");

  // Only enforce limitPerSale for non-seat orders; seat quantity is determined by the seat itself
  if (!input.seatId) {
    const maxQty = ticketType.limitPerSale ?? 10;
    if (input.quantity < 1 || input.quantity > maxQty)
      throw new UserError(`La cantidad debe ser entre 1 y ${maxQty}.`);
  }

  const discountPercent = activeDiscountPercent(discountCodeRecord);
  const appliedCodeId = discountPercent > 0 ? discountCodeRecord?.id : undefined;
  // Also for seats: a whole table with a code would get the discount on N units.
  if (discountPercent > 0 && effectiveQuantity > MAX_UNITS_WITH_DISCOUNT_CODE) {
    throw new UserError(DISCOUNT_CODE_UNITS_MESSAGE);
  }

  // Entrada gratuita: el total tiene que ser 0 aunque el tipo tenga un precio
  // cargado (createFreeTicket y el checkout dependen de este total).
  const pricing = priceOrder({
    unitPrice: Number(ticketType.price),
    isFree: ticketType.isFree,
    quantity: effectiveQuantity,
    discountPercent,
    serviceChargeRate: event?.producer?.configuration?.serviceCharge ?? 0,
  });

  // Hash of the buyer's IP: caps open checkouts per client and event, so a
  // script cannot hold the whole stock with unpaid reservations.
  const clientHash = await getCheckoutClientHash();

  let orderId: string | null = null;
  try {
    // Reserve the units and create the PENDING order in one transaction: they
    // stay reserved for the 15-minute payment window (ticket-availability.ts).
    const created = await prisma.$transaction(async (tx) => {
      if (clientHash) await assertCheckoutAllowed(tx, input.eventId, clientHash);
      await reserveTicketUnits(tx, input.ticketTypeId, effectiveQuantity);
      return tx.order.create({
        data: {
          ticketTypeId: input.ticketTypeId,
          status: "PENDING",
          quantity: effectiveQuantity,
          eventId: input.eventId,
          hasCode: discountPercent > 0,
          discountCode: appliedCodeId,
          ...pricing,
          paymentMethodId: input.paymentMethodId,
          seatId: input.seatId,
          checkoutClientHash: clientHash,
        },
        select: { id: true },
      });
    }, RESERVATION_TX_OPTIONS);
    orderId = created.id;
  } catch (error) {
    if (isUserError(error)) throw error;
    console.error(error);
    throw new UserError("No se pudo crear la orden. Intentá de nuevo.");
  }

  if (orderId) {
    redirect(`/orders/${orderId}`);
  }
}

/**
 * Venta presencial desde el dashboard: emite entradas sin pasar por un pago
 * online, así que exige un usuario de la productora con permiso de venta.
 */
async function requireEventSeller(eventId: string) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  if (!can(session.user, "events:sell")) throw new UserError("No autorizado.");
  assertProducerOperational(session.user);
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { producerId: true },
  });
  if (!event) throw new UserError("Evento no encontrado");
  assertEventBelongsToProducer(event.producerId, session.user);
  return session;
}

/**
 * Venta en boletería (efectivo). Del formulario se usan solo el tipo de
 * entrada, la cantidad, el código elegido y los datos del comprador: el
 * estado, el precio y el método de pago se resuelven acá (antes se guardaba
 * el total que mandaba el navegador y no se verificaba que el tipo de entrada
 * fuera de este evento).
 */
export async function createCashOrder(data: CashOrderInput) {
  await requireEventSeller(data.eventId);
  const [ticketType, event, code, cashPaymentMethodId] = await Promise.all([
    prisma.ticketType.findUnique({
      where: { id: data.ticketTypeId },
      select: { eventId: true, status: true, price: true, isFree: true },
    }),
    prisma.event.findUnique({
      where: { id: data.eventId },
      select: { producer: { select: { configuration: { select: { serviceCharge: true } } } } },
    }),
    data.hasCode && data.discountCode
      ? prisma.discountCode.findFirst({
          where: { id: data.discountCode, eventId: data.eventId },
          select: { id: true, status: true, expiresAt: true, discount: true },
        })
      : Promise.resolve(null),
    PaymentMethod.getCashPaymentMethodIdByEvent(data.eventId),
  ]);
  if (!ticketType || ticketType.eventId !== data.eventId) {
    throw new UserError("El tipo de entrada no es de este evento.");
  }
  if (ticketType.status === "DELETED") {
    throw new UserError("Este tipo de entrada no está disponible.");
  }
  const discountPercent = activeDiscountPercent(code);
  if (discountPercent > 0 && data.quantity > MAX_UNITS_WITH_DISCOUNT_CODE) {
    throw new UserError(DISCOUNT_CODE_UNITS_MESSAGE);
  }
  const pricing = priceOrder({
    unitPrice: Number(ticketType.price),
    isFree: ticketType.isFree,
    quantity: data.quantity,
    discountPercent,
    serviceChargeRate: event?.producer?.configuration?.serviceCharge ?? 0,
  });

  try {
    const result = await prisma.$transaction(async (tx) => {
      await reserveTicketUnits(tx, data.ticketTypeId, data.quantity);
      return tx.order.create({
        data: {
          ticketTypeId: data.ticketTypeId,
          eventId: data.eventId,
          status: "PAID",
          quantity: data.quantity,
          hasCode: discountPercent > 0,
          discountCode: discountPercent > 0 ? code?.id : undefined,
          ...pricing,
          name: data.name,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          dni: data.dni,
          paymentMethodId: cashPaymentMethodId ?? undefined,
        },
        include: { ticketType: true },
      });
    }, RESERVATION_TX_OPTIONS);
    if (result) {
      const dates = JSON.parse(result.ticketType.dates!);
      const is2x1 = result.ticketType.buyGet === 2;
      result.quantity = is2x1 ? result.quantity * 2 : result.quantity;

      const ticketsData: TicketOrderType[] = [];
      dates.forEach((dateObj: DatesType) => {
        for (let i = 0; i < result.quantity; i++) {
          ticketsData.push({
            name: result.name!,
            lastName: result.lastName!,
            dni: result.dni!,
            email: result.email!,
            base64Qr: "code",
            date: new Date(dateObj.date),
            orderId: result.id,
            eventId: result.eventId,
            status: "NOT_VALIDATED",
            ticketTypeId: result.ticketTypeId,
            isInvitation: false,
          });
        }
      });
      await issueTickets(ticketsData);
    }
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando la order");
  }
}

export async function createQuickSaleOrder(input: {
  ticketTypeId: string;
  quantity: number;
  eventId: string;
}): Promise<{ ticketIds: string[]; generatedAt: string }> {
  await requireEventSeller(input.eventId);
  // Door sales are cash: the event's cash method is resolved here (it used to
  // take whatever payment method id the browser sent).
  const cashPaymentMethodId = await PaymentMethod.getCashPaymentMethodIdByEvent(input.eventId);
  // Light loader (prices already as numbers); getEventById pulled payments, codes, etc.
  const event = await Eventos.getEventForSale(input.eventId);
  if (!event) {
    throw new UserError("Evento no encontrado");
  }
  if (!event.producer?.email) {
    throw new UserError("La productora no tiene email configurado");
  }

  const ticketType = event.ticketTypes.find(
    (tt) => tt.id === input.ticketTypeId
  );
  // It used to go on with price 0 when the ticket type was not this event's.
  if (!ticketType) {
    throw new UserError("El tipo de entrada no es de este evento.");
  }
  const totalPrice = ticketType.isFree ? 0 : ticketType.price * input.quantity;

  const result = await prisma.$transaction(async (tx) => {
    await reserveTicketUnits(tx, input.ticketTypeId, input.quantity);
    return tx.order.create({
      data: {
        ticketTypeId: input.ticketTypeId,
        status: "PAID",
        quantity: input.quantity,
        eventId: input.eventId,
        hasCode: false,
        totalPrice,
        name: "Venta Puerta",
        lastName: event.title,
        email: event.producer!.email,
        dni: "12345678",
        paymentMethodId: cashPaymentMethodId ?? undefined,
      },
      include: { ticketType: true },
    });
  }, RESERVATION_TX_OPTIONS);

  const generatedAt = new Date();
  const dates: DatesType[] = JSON.parse(result.ticketType.dates!);
  const is2x1 = result.ticketType.buyGet === 2;
  const actualQuantity = is2x1 ? result.quantity * 2 : result.quantity;

  const ticketsData: TicketOrderType[] = [];
  dates.forEach((dateObj) => {
    for (let i = 0; i < actualQuantity; i++) {
      ticketsData.push({
        name: "Venta Puerta",
        lastName: event.title,
        dni: "12345678",
        email: event.producer!.email,
        base64Qr: "code",
        date: new Date(dateObj.date),
        orderId: result.id,
        eventId: result.eventId,
        status: "VALIDATED",
        ticketTypeId: result.ticketTypeId,
        isInvitation: false,
        validatedAt: generatedAt,
      });
    }
  });

  const createdTickets = await TicketOrders.createTicketOrder(ticketsData);
  await markSoldOutIfFull(result.ticketTypeId);

  return {
    ticketIds: createdTickets.map((t) => t.id),
    generatedAt: generatedAt.toISOString(),
  };
}

/**
 * Lo llama el contador de la página de la orden al vencer. Es la única
 * transición de estado que el cliente puede pedir (PENDING → EXPIRED).
 */
export async function expireOrder(orderId: string) {
  const result = await Orders.expirePendingOrder(orderId);
  if (result.count > 0) revalidatePath(`/orders/${orderId}`);
}

export async function getAllUsersByProducerId(producerId: string) {
  const session = await requirePermission("users:view");
  if (!session.user.isSuperAdmin && session.user.producerId !== producerId) {
    throw new UserError("No autorizado.");
  }
  try {
    const result = await Users.getUsersByProducerId(producerId);
    return result;
  } catch (error) {}
}

export async function getUsersByType(
  producerId: string,
  role: OrganizationRole,
) {
  const session = await requirePermission("settings:view");
  if (!session.user.isSuperAdmin && session.user.producerId !== producerId) {
    throw new UserError("No autorizado.");
  }
  try {
    const result = await Users.getUsersByProducerAndRole(producerId, role);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo usuarios por rol");
  }
}

async function updateUser(data: Prisma.UserUpdateInput, userEmail: string) {
  try {
    const result = await Users.updateUser(data, userEmail);
    revalidatePath(`/dashboard/evento/${result.id}`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el usuario");
  }
}

async function updateUserById(data: Partial<User>, userId: string) {
  try {
    const result = await Users.updateUserById(data, userId);
    revalidatePath(`/dashboard/configuracion/usuarios/`);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el usuario");
  }
}

const ROLE_RANK: Record<OrganizationRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MANAGER: 2,
  SELLER: 1,
};

/** Same rule the invite dialog shows: OWNER → ADMIN/MANAGER/SELLER, ADMIN → MANAGER/SELLER. */
function canAssignRole(
  actorRole: string | null,
  isSuperAdmin: boolean,
  role: OrganizationRole,
): boolean {
  if (isSuperAdmin) return true;
  if (actorRole === "OWNER") return role !== "OWNER";
  if (actorRole === "ADMIN") return role === "MANAGER" || role === "SELLER";
  return false;
}

/**
 * OWNER/ADMIN managing another member of THEIR producer, with a lower role
 * (an ADMIN cannot touch an OWNER/ADMIN) and never themselves. With
 * `newRole`, also checks the role can be assigned.
 */
async function requireMemberManagement(userId: string, newRole?: OrganizationRole) {
  const { session, producerId } = await requireProducerAdmin();
  if (userId === session.user.id) throw new UserError("No podés modificar tu propio usuario.");
  const member = await prisma.producerMember.findUnique({
    where: { userId },
    select: { producerId: true, role: true, user: { select: { email: true } } },
  });
  if (!member || member.producerId !== producerId) throw new UserError("Usuario no encontrado.");
  const { role: actorRole, isSuperAdmin } = session.user;
  if (!isSuperAdmin) {
    const actorRank = actorRole && actorRole !== "SUPERADMIN" ? ROLE_RANK[actorRole] : 0;
    if (ROLE_RANK[member.role] >= actorRank) {
      throw new UserError("No podés modificar a un usuario con ese rol.");
    }
  }
  if (newRole && !canAssignRole(actorRole, isSuperAdmin, newRole)) {
    throw new UserError("No podés asignar ese rol.");
  }
  return { email: member.user.email };
}

export async function updateUserRole(userId: string, role: OrganizationRole) {
  await requireMemberManagement(userId, role);
  try {
    await Users.updateUserRole(userId, role);
    revalidatePath(`/dashboard/configuracion/usuarios/`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error actualizando rol del usuario");
  }
}

export async function deleteUser(userId: string, _clientEmail: string) {
  // The email used to clean up invitations comes from the DB, not the client.
  const target = await requireMemberManagement(userId);
  try {
    const result = await Users.deleteUser(userId, target.email ?? "");

    revalidatePath(`/dashboard/configuracion/usuarios`);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error eliminando el usuario");
  }
}

// ─────────────────────────────────────────────
// PAYMENT METHODS
// Todas las actions resuelven la productora desde la sesión: nunca aceptar
// producerId/creatorId del cliente. Nunca devolver tokens (usar
// SafePaymentMethod). MercadoPago solo se agrega vinculando la cuenta por OAuth
// (el Access Token manual se eliminó el 2026-12-29).
// ─────────────────────────────────────────────

type PaymentMethodActor = {
  userId: string;
  producerId: string;
  /** OWNER/ADMIN/SUPERADMIN gestionan todos los métodos de la productora. */
  canManageAll: boolean;
};

async function requirePaymentMethodActor(
  { write = false }: { write?: boolean } = {},
): Promise<PaymentMethodActor> {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  const { id, producerId, role, isSuperAdmin } = session.user;
  if (!producerId) throw new UserError("Sin productora asignada.");
  if (!isSuperAdmin && !isOrgManager(role)) {
    throw new UserError("No tenés permisos para gestionar métodos de pago.");
  }
  if (write) assertProducerOperational(session.user);
  return {
    userId: id,
    producerId,
    canManageAll: isSuperAdmin || isOrgAdmin(role),
  };
}

async function requireManageablePaymentMethod(
  actor: PaymentMethodActor,
  paymentMethodId: string,
) {
  const method = await PaymentMethod.getPaymentMethodOwnership(paymentMethodId);
  if (
    !method ||
    method.producerId !== actor.producerId ||
    (!actor.canManageAll && method.creatorId !== actor.userId)
  ) {
    throw new UserError("Método de pago no encontrado.");
  }
  return method;
}

async function requireEventOfActor(actor: PaymentMethodActor, eventId: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { producerId: true },
  });
  if (!event || event.producerId !== actor.producerId) {
    throw new UserError("Evento no encontrado.");
  }
}

async function requireSellerOfProducer(userId: string, producerId: string) {
  const member = await prisma.producerMember.findFirst({
    where: { userId, producerId },
    select: { id: true },
  });
  if (!member) throw new UserError("El vendedor no pertenece a la productora.");
}

function toPaymentMethodFields(data: PaymentMethodData) {
  switch (data.type) {
    case "DIGITAL":
      return {
        type: "DIGITAL" as const,
        name: data.name,
        enabled: data.enabled,
        commissionPercentage: data.commissionPercentage,
      };
    case "TRANSFER":
      return {
        type: "TRANSFER" as const,
        name: data.name,
        enabled: data.enabled,
        commissionPercentage: data.commissionPercentage,
        cbu: data.cbu,
        alias: data.alias,
        transferEmail: data.transferEmail,
        instructions: data.instructions,
      };
    case "CASH":
      return {
        type: "CASH" as const,
        name: data.name,
        enabled: data.enabled,
        userId: data.userId,
      };
  }
}

function revalidatePaymentMethodPages() {
  revalidatePath("/dashboard/configuracion/metodos-de-pago");
  revalidatePath("/dashboard/punto-de-venta");
}

/**
 * Config for the dialogs: whether the EYTickets MercadoPago OAuth app is
 * configured (env vars). Without it MercadoPago cannot be added at all.
 */
export async function getMercadoPagoLinkConfig() {
  await requirePaymentMethodActor();
  return { oauthEnabled: isMercadoPagoOAuthEnabled() };
}

export async function createPaymentMethod(
  input: PaymentMethodInput,
): Promise<SafePaymentMethod> {
  const actor = await requirePaymentMethodActor({ write: true });
  const data = paymentMethodInputSchema.parse(input);

  if (data.type === "CASH") {
    throw new UserError("Los puntos de venta se crean desde Punto de venta.");
  }
  if (data.type === "DIGITAL") {
    // DIGITAL methods are created only by the OAuth callback (upsertLinkedAccount).
    throw new UserError('Vinculá tu cuenta con el botón "Vincular con MercadoPago".');
  }

  const method = await PaymentMethod.createPaymentMethod({
    ...toPaymentMethodFields(data),
    producerId: actor.producerId,
    creatorId: actor.userId,
  });
  revalidatePaymentMethodPages();
  return method;
}

export async function createPuntoDeVenta(
  input: PointOfSaleInput,
): Promise<SafePaymentMethod> {
  const actor = await requirePaymentMethodActor({ write: true });
  const data = pointOfSaleInputSchema.parse(input);
  await requireSellerOfProducer(data.userId, actor.producerId);

  const method = await PaymentMethod.createPaymentMethod({
    ...toPaymentMethodFields({ type: "CASH", ...data }),
    producerId: actor.producerId,
    creatorId: actor.userId,
  });
  revalidatePath("/dashboard/punto-de-venta");
  return method;
}

export async function updatePaymentMethod(
  input: PaymentMethodInput,
  paymentMethodId: string,
): Promise<SafePaymentMethod> {
  const actor = await requirePaymentMethodActor({ write: true });
  const current = await requireManageablePaymentMethod(actor, paymentMethodId);
  const data = paymentMethodInputSchema.parse(input);

  if (data.type !== current.type) {
    throw new UserError("No se puede cambiar el tipo del método de pago.");
  }
  if (data.type === "CASH") {
    await requireSellerOfProducer(data.userId, actor.producerId);
  }

  const method = await PaymentMethod.updatePaymentMethod(
    toPaymentMethodFields(data),
    paymentMethodId,
  );
  revalidatePaymentMethodPages();
  return method;
}

export async function deletePaymentMethod(paymentMethodId: string) {
  const actor = await requirePaymentMethodActor({ write: true });
  await requireManageablePaymentMethod(actor, paymentMethodId);
  try {
    const result =
      await PaymentMethod.deletePaymentMethodAction(paymentMethodId);
    revalidatePaymentMethodPages();
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error eliminando metodo de pago");
  }
}

/** Desvincula la cuenta de MercadoPago (borra los tokens). El método queda sin poder cobrar. */
export async function unlinkMercadoPagoPaymentMethod(paymentMethodId: string) {
  const actor = await requirePaymentMethodActor({ write: true });
  const method = await requireManageablePaymentMethod(actor, paymentMethodId);
  if (method.type !== "DIGITAL") {
    throw new UserError("Solo se puede desvincular un método de MercadoPago.");
  }
  await unlinkMercadoPagoAccount(paymentMethodId, actor.producerId);
  revalidatePaymentMethodPages();
}

type AssignPaymentMethodsInput = {
  eventId: string;
  paymentMethodIds: string[];
};

export async function assignPaymentMethodsToEvent({
  eventId,
  paymentMethodIds,
}: AssignPaymentMethodsInput) {
  const actor = await requirePaymentMethodActor({ write: true });
  await requireEventOfActor(actor, eventId);
  try {
    const result = await PaymentMethod.assignPaymentMethodsToEvent({
      eventId,
      paymentMethodIds,
    });
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error asignando método de pago");
  }
}

type UnassignInput = {
  eventId: string;
  paymentMethodId: string;
};

export async function unassignPaymentMethodFromEvent({
  eventId,
  paymentMethodId,
}: UnassignInput) {
  const actor = await requirePaymentMethodActor({ write: true });
  await requireEventOfActor(actor, eventId);
  try {
    const methods = await PaymentMethod.unassignPaymentMethodFromEvent({
      eventId,
      paymentMethodId,
    });
    return methods;
  } catch (error) {
    rethrowUnlessUserError(error, "Error quitando método de pago");
  }
}

/**
 * Métodos visibles para el usuario de la sesión: OWNER/ADMIN ven todos los de
 * la productora; el resto, solo los que crearon.
 */
export async function getMyPaymentMethods(): Promise<SafePaymentMethod[]> {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  // Vendedores (SELLER) no gestionan métodos de pago: lista vacía, sin error,
  // para no romper páginas que pueden abrir (detalle de evento, etc.)
  if (!session.user.isSuperAdmin && !isOrgManager(session.user.role)) return [];
  const actor = await requirePaymentMethodActor();
  return actor.canManageAll
    ? PaymentMethod.getPaymentMethodsByProducerId(actor.producerId)
    : PaymentMethod.getPaymentMethodsByCreatorId(actor.userId, actor.producerId);
}

/** Todos los métodos de la productora de la sesión (wizard de creación de eventos). */
export async function getProducerPaymentMethods(): Promise<SafePaymentMethod[]> {
  const actor = await requirePaymentMethodActor();
  return PaymentMethod.getPaymentMethodsByProducerId(actor.producerId);
}

export async function getMyPaymentMethod(
  paymentMethodId: string,
): Promise<SafePaymentMethod | null> {
  const actor = await requirePaymentMethodActor();
  return PaymentMethod.getSafePaymentMethodById(paymentMethodId, actor.producerId);
}

/**
 * Entrada gratis (precio 0 o 100% de descuento). El servidor verifica que la
 * orden realmente no tenga nada que cobrar antes de emitir.
 */
export async function createFreeTicket(
  orderId: string,
  buyerData: BuyerDataInput,
) {
  const buyer = buyerDataSchema.parse(buyerData);
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      totalPrice: true,
      ticketType: { select: { isFree: true } },
    },
  });
  if (!order || order.status !== "PENDING") {
    throw new UserError("La orden ya no está disponible.");
  }
  const isFree =
    order.ticketType.isFree || Number(order.totalPrice ?? 0) === 0;
  if (!isFree) throw new UserError("Esta orden no es gratuita.");

  const saved = await Orders.saveBuyerData(orderId, buyer);
  if (saved.count === 0) throw new UserError("La orden ya no está disponible.");

  try {
    await markOrderAsPaid(orderId);
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando free ticket");
  }
  revalidatePath(`/orders/${orderId}`);
}

export async function createTransferOrder(
  buyerData: BuyerDataInput,
  orderId: string,
  paymentMethodId: string,
) {
  const buyer = buyerDataSchema.parse(buyerData);

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { eventId: true, seatId: true },
  });
  if (!order) throw new UserError("Orden no encontrada.");
  // El mapa de asientos no soporta esperas largas de transferencia (el hold expira rápido)
  if (order.seatId) {
    throw new UserError("Las compras con asiento no se pueden pagar por transferencia.");
  }
  const assigned = await prisma.eventPayment.findFirst({
    where: {
      eventId: order.eventId,
      paymentMethodId,
      paymentMethod: { type: "TRANSFER", enabled: true },
    },
    select: { id: true },
  });
  if (!assigned) throw new UserError("Método de pago no disponible para este evento.");

  // Only a PENDING order still inside its payment window (its units are
  // reserved) can become a transfer, which then holds them until confirmed.
  const updated = await Orders.markOrderAwaitingTransfer(orderId, {
    ...buyer,
    paymentMethodId,
  });
  if (updated.count === 0) {
    const current = await prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true },
    });
    if (current?.status === "AWAITING_TRANSFER") return; // double click: no-op
    throw new UserError("La orden venció. Volvé a elegir tus entradas.");
  }

  const fullOrder = await Orders.getOrderById(orderId);
  if (!fullOrder || !fullOrder.email) return;

  const paymentMethod = await prisma.paymentMethod.findUnique({
    where: { id: paymentMethodId },
    select: { cbu: true, alias: true, transferEmail: true, instructions: true },
  });
  if (!paymentMethod) return;

  await sendTransferInstructionsEmail({
    recipientEmail: fullOrder.email,
    eventTitle: fullOrder.event?.title ?? "",
    orderId: fullOrder.id,
    ticketTitle: fullOrder.ticketType?.title ?? "",
    quantity: fullOrder.quantity,
    totalPrice: Number(fullOrder.totalPrice ?? 0),
    cbu: paymentMethod.cbu,
    alias: paymentMethod.alias,
    transferEmail: paymentMethod.transferEmail,
    instructions: paymentMethod.instructions,
  });

  revalidatePath(`/orders/${orderId}`);
}

// ─────────────────────────────────────────────
// TRANSFER ORDER CONFIRMATION (producer dashboard)
// ─────────────────────────────────────────────

/**
 * Confirming a transfer issues tickets on the producer's word that the money
 * arrived in its bank account: OWNER/ADMIN/MANAGER only (events:edit), not
 * SELLER (it used to check only that the event was the producer's). Allowed
 * while the producer is suspended: it settles purchases already made.
 */
async function requireTransferManager(eventId: string) {
  return requireEventAccess(eventId, "events:edit", { allowBlockedProducer: true });
}

export async function getPendingTransferOrdersAction(eventId: string) {
  await requireTransferManager(eventId);
  const orders = await Orders.getPendingTransferOrdersByEvent(eventId);
  return orders.map((order) => ({
    id: order.id,
    reference: getOrderReference(order.id),
    name: order.name,
    lastName: order.lastName,
    email: order.email,
    quantity: order.quantity,
    totalPrice: order.totalPrice !== null ? Number(order.totalPrice) : null,
    createdAt: order.createdAt,
    ticketType: order.ticketType ? { title: order.ticketType.title } : null,
  }));
}

export async function confirmTransferOrderAction(orderId: string, eventId: string) {
  const session = await requireTransferManager(eventId);

  const confirmed = await prisma.order.updateMany({
    where: { id: orderId, eventId, status: "AWAITING_TRANSFER" },
    data: { confirmedAt: new Date(), confirmedById: session.user.id },
  });
  // Solo emitir si la orden realmente era una transferencia pendiente de ESTE
  // evento (un doble click o una orden de otro evento no emite nada)
  if (confirmed.count > 0) {
    await markOrderAsPaid(orderId);
  }
  revalidatePath(`/dashboard/evento/${eventId}/transferencias`);
}

export async function cancelTransferOrderAction(orderId: string, eventId: string) {
  await requireTransferManager(eventId);

  await prisma.order.updateMany({
    where: { id: orderId, eventId, status: "AWAITING_TRANSFER" },
    data: { status: "EXPIRED" },
  });
  revalidatePath(`/dashboard/evento/${eventId}/transferencias`);
}

async function sendTicketMail(tickets: TicketOrderType[]) {
  const qrTickets: QrTicketEmailData[] = [];
  const eventData = await Eventos.getEventById(tickets[0].eventId!);

  for (const ticket of tickets) {
    qrTickets.push({
      code: ticket.code ?? 0,
      ticketId: ticket.id ?? "",
      date: ticket.date,
      ticketType: { title: ticket.ticketType?.title ?? "" },
    });
  }

  await sendTicketConfirmationEmail({
    recipientEmail: tickets[0].email,
    eventTitle: eventData?.title ?? "",
    eventLocation: eventData?.venue ?? eventData?.city ?? "",
    eventAddress: eventData?.address ?? "",
    tickets: qrTickets,
  });
}

async function setQrCode(ticketId = "") {
  return `${process.env.BASE_URL}/api/tickets/qr/${ticketId}`;
}

export async function validateTicketById(
  ticketId: string,
  eventId: string,
  sessionId: string
) {
  const session = await ValidatorToken.getActiveSession(sessionId);
  if (!session || session.eventId !== eventId) {
    throw new UserError("Sesión de validación inválida o expirada");
  }
  try {
    return await TicketOrders.atomicValidateTicket(ticketId, eventId, sessionId);
  } catch (error) {
    rethrowUnlessUserError(error, "Error validando el ticket");
  }
}

export async function invalidateTicketById(ticketId: string, sessionId: string) {
  const session = await ValidatorToken.getActiveSession(sessionId);
  if (!session) {
    throw new UserError("Sesión de validación inválida o expirada");
  }
  try {
    return await TicketOrders.atomicInvalidateTicket(ticketId, sessionId, session.eventId);
  } catch (error) {
    rethrowUnlessUserError(error, "Error invalidando el ticket");
  }
}

export async function getAllUserConfiguration(userId: string) {
  const session = await requireUser();
  if (session.user.id !== userId) throw new UserError("No autorizado.");
  try {
    const result = await Configuration.getAllUserConfiguration(userId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error get notificaciones");
  }
}

async function createUserConfiguration(userId: string) {
  try {
    const result = await Configuration.createUserConfiguration(userId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando configuracion del usuario");
  }
}

export async function updateUserConfiguration(
  data: Partial<UserConfiguration>,
  configId: string,
  userId: string,
) {
  const session = await requireUser();
  if (session.user.id !== userId) throw new UserError("No autorizado.");
  if (configId) {
    const config = await prisma.userConfiguration.findUnique({
      where: { id: configId },
      select: { userId: true },
    });
    if (!config || config.userId !== session.user.id) throw new UserError("No autorizado.");
  }
  try {
    if (!configId) {
      const resp = await Configuration.createUserConfiguration(userId);
      await Configuration.updateUserConfiguration(data, resp.id);
    } else {
      await Configuration.updateUserConfiguration(data, configId);
    }

    revalidatePath(`/dashboard/configuracion`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando la configuracion");
  }
}

export async function getServiceCharge(producerId: string) {
  try {
    const result = await Configuration.getProducerConfiguration(producerId);
    return result?.serviceCharge ?? 0;
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo service charge");
  }
}

export async function createDiscountCode(data: DiscountCode) {
  if (!data.eventId) throw new UserError("Falta el evento del código.");
  await requireEventAccess(data.eventId, "events:edit");
  try {
    const result = await Code.createDiscountCode(data);

    revalidatePath(`/dashboard/evento/${result.eventId}`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando el código de descuento");
  }
}

export async function updateDiscountCode(
  data: DiscountCode,
  discountCodeId: string,
) {
  const { eventId } = await requireDiscountCodeAccess(discountCodeId, "events:edit");
  try {
    // The code stays in its event: ignore a client-sent eventId.
    const result = await Code.updateDiscountCode(discountCodeId, { ...data, eventId });
    revalidatePath(`/dashboard/evento/${result.eventId}`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el evento");
  }
}

export async function deleteDiscountCode(discountCodeId: string) {
  await requireDiscountCodeAccess(discountCodeId, "events:edit");
  try {
    const data = { status: "DELETED" };
    const result = await Code.updateDiscountCode(discountCodeId, data as DiscountCode);

    revalidatePath(`/dashboard/evento/${result.eventId}`);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error editando el evento");
  }
}

export async function getDiscountCodeById(discountCodeId: string) {
  await requireDiscountCodeAccess(discountCodeId, "events:view");
  try {
    const result = await Code.getDiscountCodeById(discountCodeId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error en getDiscountCodeById");
  }
}

/**
 * A validator token grants access to the event's validation app (buyer data +
 * validating tickets), so managing tokens/sessions requires a user of the
 * event's producer with the validators permission.
 */
async function requireEventValidatorsManager(
  eventId: string,
  { write = false }: { write?: boolean } = {},
) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  if (!can(session.user, "events:validators")) throw new UserError("No autorizado.");
  // Reads (token list) stay available in read-only mode.
  if (write) assertProducerOperational(session.user);
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { producerId: true },
  });
  if (!event) throw new UserError("Evento no encontrado");
  assertEventBelongsToProducer(event.producerId, session.user);
  return session;
}

/** Resolves the token's event from the DB (never trusts a client eventId). */
async function requireValidatorTokenManager(tokenId: string) {
  const token = await prisma.validatorToken.findUnique({
    where: { id: tokenId },
    select: { eventId: true },
  });
  if (!token) throw new UserError("Token no encontrado");
  // Only used by mutations (update/delete token).
  await requireEventValidatorsManager(token.eventId, { write: true });
  return token.eventId;
}

export async function createValidatorToken(data: {
  token: string;
  notes?: string | null;
  endDate?: Date | null;
  eventId: string;
}) {
  await requireEventValidatorsManager(data.eventId, { write: true });
  await assertValidatorLimit(data.eventId);
  if (!/^[A-Z0-9@!]{8}$/.test(data.token)) {
    throw new UserError("Token de validador inválido.");
  }
  try {
    await ValidatorToken.createValidatorToken(data);
    revalidatePath(`/dashboard/evento/${data.eventId}`);
  } catch (error) {
    rethrowUnlessUserError(error, "Error validators token");
  }
}

/**
 * Logout of the validator app: the door staff ends ITS OWN session. Public on
 * purpose (validators have no user account); knowing the session id is what
 * proves being that session. Producers close sessions by deactivating the
 * token (updateValidatorToken → expireSessionsOfToken).
 */
export async function endValidatorSession(sessionId: string) {
  try {
    await ValidatorToken.expireSession(sessionId);
  } catch (error) {
    rethrowUnlessUserError(error, "Error revocando sesión");
  }
}

export async function getValidatorStats(eventId: string, sessionId: string) {
  const session = await ValidatorToken.getActiveSession(sessionId);
  if (!session || session.eventId !== eventId) {
    throw new UserError("Sesión inválida o sin acceso a este evento");
  }
  const [stats, validatedBySession] = await Promise.all([
    TicketOrders.getValidatorStatsByEvent(eventId),
    TicketOrders.getValidatedCountBySession(sessionId),
  ]);
  return { ...stats, validatedBySession };
}

export async function getEventTitle(eventId: string) {
  return Eventos.getEventTitleById(eventId);
}

export async function getTokensByEvent(eventId: string) {
  await requireEventValidatorsManager(eventId);
  try {
    const result = await ValidatorToken.getTokensByEvent(eventId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error getTokensByEvent");
  }
}

export async function deleteTokenById(tokenId: string) {
  await requireValidatorTokenManager(tokenId);
  try {
    const result = await ValidatorToken.deleteTokenById(tokenId);
    revalidatePath(`/dashboard`);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error eliminando token de validación");
  }
}

export async function updateValidatorToken(
  tokenId: string,
  data: { notes?: string | null; isActive?: boolean },
) {
  const eventId = await requireValidatorTokenManager(tokenId);
  try {
    const result = await ValidatorToken.updateValidatorToken(tokenId, data);
    // Deactivating a token also closes the sessions opened with it.
    if (data.isActive === false) await ValidatorToken.expireSessionsOfToken(tokenId);
    revalidatePath(`/dashboard/evento/${eventId}/validadores`);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error actualizando token de validación");
  }
}

export async function createUserInvitation(data: InvitationType) {
  const { session, producerId } = await requireProducerAdmin();
  if (!data.role || !canAssignRole(session.user.role, session.user.isSuperAdmin, data.role)) {
    throw new UserError("No podés invitar usuarios con ese rol.");
  }
  try {
    // Producer and inviter always come from the session.
    const result = await UserInvitation.createUserInvitation({
      ...data,
      producerId,
      inviterId: session.user.id,
    });
    revalidatePath("/dashboard/configuracion/usuarios");
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando la invitación");
  }
}
export async function removeInvitationById(invitadionId: string) {
  const { producerId } = await requireProducerAdmin();
  const invitation = await prisma.invitation.findUnique({
    where: { id: invitadionId },
    select: { producerId: true },
  });
  if (!invitation || invitation.producerId !== producerId) {
    throw new UserError("Invitación no encontrada.");
  }
  try {
    const result = await UserInvitation.removeInvitationById(invitadionId);
    revalidatePath("/dashboard/configuracion/usuarios");
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error eliminando la invitación");
  }
}

async function getInvitationsByUser(userId: string) {
  try {
    const result = await UserInvitation.getInvitationsByUser(userId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo invitations");
  }
}

export async function getPendingInvitationsByUser(userId: string) {
  const session = await requireUser();
  if (session.user.id !== userId) throw new UserError("No autorizado.");
  try {
    const result = await UserInvitation.getPendingInvitationsByUser(userId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo invitations");
  }
}

export async function getInvitationsById(invitationId: string) {
  try {
    const result = await UserInvitation.getInvitationsById(invitationId);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error getInvitationsById");
  }
}

export async function registerUser(data: { email: string; password: string }) {
  try {
    const userData = await Users.getUserByEmailForRegister(data.email);
    if (userData) {
      return true;
    }

    const userInvitation = await UserInvitation.getInvitationsByEmail(
      data.email,
    );
    if (!userInvitation) {
      throw new UserError("No se ha encontrado una invitación");
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);
    const result = await Users.createUser({
      email: data.email,
      password: hashedPassword,
    });

    await prisma.producerMember.create({
      data: {
        userId: result.id,
        producerId: userInvitation.producerId,
        role: userInvitation.role,
      },
    });

    await UserInvitation.acceptInvitation(userInvitation.id);
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando el usuario");
  }
}

export async function resetPassword(email: string) {
  try {
    const existingUser = await Users.getUserByEmailForRegister(email);
    if (!existingUser) {
      return { ok: false };
    }

    const passwordResetToken = await generatePasswordResetToken(email);
    await sendPasswordResetEmail({
      recipientEmail: passwordResetToken.email,
      resetToken: passwordResetToken.token,
    });
    return { ok: true };
  } catch (error) {
    rethrowUnlessUserError(error, "Error reiniciando contraseña");
  }
}

export async function confirmNewPassword(password: string, token: string) {
  try {
    if (!token) return { ok: false };
    const existingToken = await getPasswordResetTokenByToken(token);
    if (!existingToken) return { ok: false };
    const hasExpired = new Date(existingToken.expires) < new Date();
    if (hasExpired) return { ok: false };
    const existingUser = await Users.getUserByEmail(existingToken.email);
    if (!existingUser) return { ok: false };

    const hashedPassword = await bcrypt.hash(password, 10);
    existingUser.password = hashedPassword;

    await Users.updateUser(existingUser, existingUser.email!);
    await removePasswordResetTokenById(existingToken.id);

    return { ok: true };
  } catch (error) {
    rethrowUnlessUserError(error, "Error confirmando nueva contraseña");
  }
}

export type InvitationMethodInput = {
  quantity: number;
  email: string;
  ticketTypeId: string;
  isInvitation: boolean;
  status: string;
  eventId: string | undefined;
  name?: string;
  lastName?: string;
  dni?: string;
  totalPrice: number;
};

export type BulkInvitationRow = {
  email: string;
  name?: string;
  lastName?: string;
  dni?: string;
  ticketTypeId: string;
  quantity: number;
};

export type BulkInvitationResult = {
  success: number;
  errors: Array<{ row: number; email: string; message: string }>;
};

/**
 * ProducerConfiguration limits: 0 or null = no limit (only enforced when the
 * superadmin sets a number > 0).
 */
async function getProducerLimits(eventId: string) {
  const event = await Eventos.getEventHeader(eventId);
  if (!event) throw new UserError("Evento no encontrado");
  const config = await prisma.producerConfiguration.findUnique({
    where: { producerId: event.producerId },
    select: { maxInvitesPerEvent: true, maxValidatorsPerEvent: true },
  });
  return {
    maxInvites: config?.maxInvitesPerEvent ?? 0,
    maxValidators: config?.maxValidatorsPerEvent ?? 0,
  };
}

async function assertInvitationLimit(eventId: string, requested: number) {
  const { maxInvites } = await getProducerLimits(eventId);
  if (maxInvites <= 0) return;
  const used = await prisma.order.aggregate({
    _sum: { quantity: true },
    where: { eventId, isInvitation: true, status: "PAID" },
  });
  const usedQuantity = used._sum.quantity ?? 0;
  if (usedQuantity + requested > maxInvites) {
    throw new UserError(
      `Llegaste al máximo de invitaciones de este evento (${maxInvites}). Quedan ${Math.max(0, maxInvites - usedQuantity)}.`,
    );
  }
}

async function assertValidatorLimit(eventId: string) {
  const { maxValidators } = await getProducerLimits(eventId);
  if (maxValidators <= 0) return;
  const active = await prisma.validatorToken.count({ where: { eventId, isActive: true } });
  if (active >= maxValidators) {
    throw new UserError(
      `Llegaste al máximo de validadores activos de este evento (${maxValidators}). Desactivá uno para crear otro.`,
    );
  }
}

export async function inviteUserToEvent(
  data: InvitationMethodInput,
): Promise<{ customizationToken?: string }> {
  try {
    if (!data.eventId) throw new UserError("Falta el evento de la invitación.");
    const eventId = data.eventId;
    await requireEventAccess(eventId, "events:edit");
    await assertInvitationLimit(eventId, data.quantity);

    const hasFullIdentity = Boolean(data.name && data.lastName);
    const isCustomizable = !hasFullIdentity;
    const customizationToken = isCustomizable ? randomUUID() : undefined;

    const invitedTicketType = await prisma.ticketType.findUnique({
      where: { id: data.ticketTypeId },
      select: { eventId: true },
    });
    if (!invitedTicketType || invitedTicketType.eventId !== eventId) {
      throw new UserError("El tipo de entrada no es de este evento.");
    }

    const orderPayload = {
      quantity: data.quantity,
      // For customizable invitations we still store the recipient email so it
      // can be displayed in the dashboard list (name/lastName/dni stay null
      // until the guest fills the customization form).
      email: data.email || null,
      name: isCustomizable ? null : (data.name ?? null),
      lastName: isCustomizable ? null : (data.lastName ?? null),
      dni: isCustomizable ? null : (data.dni ?? null),
      ticketTypeId: data.ticketTypeId,
      isInvitation: true,
      // Invitations are always issued as PAID with price 0 (never trust the client).
      status: "PAID" as const,
      eventId,
      totalPrice: 0,
      customizationToken: customizationToken ?? null,
    };

    // Invitations consume the ticket type's units like sales: reserve them in
    // the same transaction that creates the (PAID, price 0) order.
    const result = await prisma.$transaction(async (tx) => {
      await reserveTicketUnits(tx, data.ticketTypeId, data.quantity);
      return tx.order.create({
        data: orderPayload,
        include: { ticketType: true },
      });
    }, RESERVATION_TX_OPTIONS);
    if (result) {
      const dates = JSON.parse(result.ticketType.dates!);
      const is2x1 = result.ticketType.buyGet === 2;
      result.quantity = is2x1 ? result.quantity * 2 : result.quantity;

      const ticketsData: TicketOrderType[] = [];
      dates.forEach((dateObj: DatesType) => {
        for (let i = 0; i < result.quantity; i++) {
          ticketsData.push({
            name: isCustomizable ? "" : result.name!,
            lastName: isCustomizable ? "" : result.lastName!,
            dni: isCustomizable ? "" : result.dni!,
            email: isCustomizable ? "" : result.email!,
            base64Qr: "code",
            date: new Date(dateObj.date),
            orderId: result.id,
            eventId: result.eventId,
            status: "NOT_VALIDATED",
            ticketTypeId: result.ticketTypeId,
            isInvitation: true,
          });
        }
      });
      const createdTickets = await TicketOrders.createTicketOrder(ticketsData);
      await markSoldOutIfFull(result.ticketTypeId);

      revalidatePath(`/dashboard/evento/${result.eventId}`);
      revalidatePath(`/dashboard/evento/ticket-types/${result.eventId}`);

      if (data.email) {
        if (!isCustomizable) {
          // Complete invitation: send ticket confirmation with QR codes
          await sendTicketMail(
            createdTickets as unknown as TicketOrderType[]
          ).catch(() => {});
        } else {
          const event = await Eventos.getEventById(result.eventId);
          if (event) {
            const eventDates = event.dates
              ? (() => {
                  try {
                    const parsed = JSON.parse(event.dates) as DatesType[];
                    return parsed[0]?.date
                      ? new Date(parsed[0].date).toLocaleDateString("es-AR", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })
                      : "";
                  } catch {
                    return "";
                  }
                })()
              : "";

            const baseUrl = SITE_URL.replace(/\/$/, "");
            const customizationUrl = `${baseUrl}/invitaciones/${customizationToken}`;

            await sendEventInvitationEmail({
              recipientEmail: data.email,
              eventTitle: event.title,
              eventDate: eventDates,
              eventLocation: event.address,
              customizationUrl,
            }).catch(() => {
              // Email failure should not block invitation creation
            });
          }
        }
      }

      return { customizationToken };
    }
    return {};
  } catch (error) {
    rethrowUnlessUserError(error, "Error creando la invitación");
  }
}

export async function bulkInviteUsersToEvent(
  eventId: string,
  rows: BulkInvitationRow[],
): Promise<BulkInvitationResult> {
  await requireEventAccess(eventId, "events:edit");
  // Check the whole file against the limit up front (each row checks again).
  await assertInvitationLimit(
    eventId,
    rows.reduce((total, row) => total + row.quantity, 0),
  );

  const result: BulkInvitationResult = { success: 0, errors: [] };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    try {
      await inviteUserToEvent({
        quantity: row.quantity,
        email: row.email,
        ticketTypeId: row.ticketTypeId,
        isInvitation: true,
        status: "PAID",
        eventId,
        name: row.name,
        lastName: row.lastName,
        dni: row.dni,
        totalPrice: 0,
      });
      result.success++;
    } catch (error) {
      result.errors.push({
        row: i + 1,
        email: row.email,
        // Only user-facing messages (limits, wrong ticket type…); internal
        // errors are logged by rethrowUnlessUserError and shown generically.
        message: getActionErrorMessage(error, "No se pudo crear la invitación."),
      });
    }
  }

  revalidatePath(`/dashboard/evento/${eventId}`);
  return result;
}

export async function submitCustomizationForm(
  token: string,
  tickets: Array<{
    id: string;
    name: string;
    lastName: string;
    dni: string;
    email: string;
  }>,
) {
  const order = await Orders.getOrderByCustomizationToken(token);

  if (!order) throw new UserError("Invitación no encontrada");
  if (order.customizedAt) throw new UserError("Esta invitación ya fue completada");

  await TicketOrders.updateInvitationTicketOrders(tickets);

  const firstTicket = tickets[0];
  await Orders.markOrderAsCustomized(order.id, {
    name: firstTicket.name,
    lastName: firstTicket.lastName,
    dni: firstTicket.dni,
    email: firstTicket.email,
  });

  // Send ticket confirmation with QR codes after guest completes their data
  if (firstTicket.email && order.event) {
    await sendTicketConfirmationEmail({
      recipientEmail: firstTicket.email,
      eventTitle: order.event.title,
      eventLocation: order.event.venue ?? order.event.city ?? "",
      eventAddress: order.event.address,
      tickets: order.tickets.map((t) => ({
        code: t.code ?? 0,
        ticketId: t.id,
        date: t.date,
        ticketType: { title: order.ticketType?.title ?? "" },
      })),
    }).catch(() => {});
  }
}

export async function getInvitationByToken(token: string) {
  return await Orders.getOrderByCustomizationToken(token);
}

export async function updateInvitationTicketOrders(
  tickets: Partial<TicketOrder>[],
) {
  const ids = tickets.map((t) => t.id).filter((id): id is string => Boolean(id));
  if (ids.length !== tickets.length) throw new UserError("Entradas inválidas.");
  await requireTicketOrdersAccess(ids, "events:edit");
  try {
    const result = await TicketOrders.updateInvitationTicketOrders(tickets);
    return result;
  } catch (error) {
    rethrowUnlessUserError(error, "Error actualizando las invitaciones");
  } finally {
    redirect("/dashboard/eventos");
  }
}

async function getTicketOrderById(ticketId: string) {
  try {
    const result = await TicketOrders.getTicketOrderById(ticketId);
    return serialize(result);
  } catch (error) {
    rethrowUnlessUserError(error, "Error trayendo la orden de tickets");
  }
}

export const downloadPdfFile = async (ticketId: string) => {
  const response = await getTicketOrderById(ticketId);
  if (!response) return;
  const qrCodeBase64 = await setQrCode(response.id);
  const formattedDate = `${new Date(
    response.date,
  ).toLocaleDateString()} - ${new Date(response.date).getHours()}:${String(
    new Date(response.date).getMinutes(),
  ).padStart(2, "0")}hs.`;
  // Crear PDF
  const doc = new jsPDF();
  doc.addImage(
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAxcAAAB+CAYAAABWM+wzAAAACXBIWXMAAAsSAAALEgHS3X78AAAWUElEQVR4nO3dS44lNRbG8cgGxsAyelZSqydsgB30OtgBqh3UdtgAk54w62VAjRHcVmSVsyIj4+HHOcfn2P+flGqJhsx7bYfDX/gRT4/HYwEAAEOxuLk/0WQA7H1NiQAAEFbPJ4Rnf5vQAUxMO1xYdnrROzOtsiopF6axdNW0Uc06GW0AIFVWkuUy4jXFwLGfKO1p/zlpM8BEmLkA5vXgpo8KdwNc2pSsEQIqYQOYyEjhIvJAycOsBeZEwIA0BpLtRp9FTt+PtgEMSDtcPBl3khEHSgQL9EbAgCbCRp4Zl6VuvzPtAhjEPwy+Bh0G4B/7bWDlsfkBZZFQDsAgLMKFtUidE7MWAGY284CSwfQxygUIzipcWA92I3RMBAt4ww0dvcw0oGTwnIdyAoKq3nPx9NNvxRf948O7KdvJUVn1KIu7Opu1fnpyWCcu91/k9DdcU0MYfaMvg+VybP4GgqmeuXh8eOf9QnfbiSsOOOh8IYEBEHob7ak1T+HbUX5AEKZ7Lp5++s26VLp3RjUzPLV/yujvYA7cyOHBCINyriU5lCUQQFO4qJm96BAwuvGyHAqoxI0cXkRsi8xW6KBcAeeaZy5YHpWP5VAIiJs4vOAkQFDGQACXG7r/+PGbvIv3n/8t+qbr7IXxE3yTTarb8vq+sEwavHyv2/qy+0w4cFg/MerE/Pp5o1M5cU25E+GFjwx67fACUMAhkT0Xv//v38X/zWjLo+4GISyHAgARnpfFECzsUeaAM2IbumsChjG1DmgfLPazFiyHwgC4gcMbN23y8/46rpF+KHvAkctw8d0vf6oOXkfc3N1jORRghBs4vHFxIiAz0y7QPwFO3M5clASMAMujxDsflkNhMtzAgc+hgmDhDv0T4ID4ey5mXh7FcihMghs4PDFvj+mYcYKFS/RPQGfPp0U9fv3q8mL89udl+fhe7317HU6PapLKa1sm1suhjuvM9J2ImFv1KS3n/Y2P9vv683FNBWF2apDhi1FRj1OkbLVeE9SVrZL6qqqbl6Non3746/IXfPdL/tG06+xF6WDbOGA0DYzWsvKwHOptnWUeHQzIqL6OjvsbH+339WfjmgpEfUC5DRbMWmACVv3f3d8hfNRrrcOj//62Pp4fy60307vZi1IjLo9KwWL/z9nEjYkx+IYnau2RYBEOfVO+x8mP188XwVmZlvxIlJmG27p4mfPPCRicHvXJ3cvylG48BAsAMLb29yyFCot6OxZxsL4V+bNrsy6Xw7ooXlA86+lRnpZDAc7QwcMTsfa49veGB3UAWqKHiSsEjU88lMHLZ3gVLlgeVYblUMCL2Tt2DIZgMYxZ+6YZB92zhgxv3/nxZuaC5VFvdZ61IFggCgIGvGhqi0fBAgiAp/ifzFQGLr9n9TmLsyyPOgsWPNECDs1+U0NwZw+R6ONDm6Ffou99a/Qycfv9vj76h2n24u542hI1x9Mayz7GkOVQ16JszJf0+PDu8JrJPb55MJwxL8z7NeV04F3cDtP1OsKshUWbIXAhgHQPHu2e5HpscRgulsyAsc5eaA6eer9cj+VQQDUCxkTOBrKRBp9XwcL79+gVPo/+ruOyok+am2j9350gJ3QdvPnM69+N0K+ehotcJQEj0sv1ct9pwZMb4BQ388ntB58d+susNhhthtHzTJaDOgfOhL0npTAT5Xq6DBcsj7p/p4USBmQAhpMGnp5ukJ3eW1Qs6nLT7ed2UJZDPfDgxY5VwrWBiO/ZuZ25mHF5FMuhADHMXuAN45Bx2gY7PTzKNtr+NY/hMhpe6CgizH0paoBsXhaVjLQ86umHv978M5ZDAdUIGDjUa7C5PkD6+L76sER1ox+KQcgoY7S+fzbclxRlhYsZl0exHKpegBcnVtF+v8vg6MgbWF5TPfply4dHX+5l93289aCtNlRItQ/ruu8UMuiLkIRpC9ECZPbMxWzLo7775c81YBz+fyyHAqpwUw/gbqCqNQC17N89buC+CxYWAfPqb2gGD2Yy0FHWssk3eMnmJbFlUclIy6PWgGE0Pc2AC7NgvXBwRwNQqYGnYv/+PIDwuBzq7B7jbQZ4/3k0wkbv4+cxLdcPviJeE0W9bJq9uPv3tN/e3RMdH9DmaE8TYlv78fTT3D6UHujkHi9uaf9dJctRm9ZnnfElrGfWB7WTvogVwRU/wskNGJosO59tmGA5FCCGG+agJAacGn18zgmAW9oPktJ3jBQozkh/B4N7vNv+JwUKQoU5l+Ud9YG22vyw9uxFr4AhjGABYEgRBsy9Zi3W+1f0QHHG+wyWVwQKjKRqz0Xu6VHa+y8ssRwqX+RTlaRPRcN1cROw82hdUxaDmdq+XWH9vYuB23pQyO8F/75G3VvV+9IY4NiDAWOPx69fbf6i3+Oqvave0K1xPG3xZ4jd8Yw8qAr79OXzfoCqz7/5b93VreNrhYDR0dXAVXIA6v3hkZWzEwgX44cyZ39LI3S0hgwCBiy9HtMyk1RLPZaNtDxKEIMp4As6cIfWvnv70/oJvfXv1mFnHyyky1eC5mdqWSrFJm8Y4n4koClccHoUEIfzGzQdunMSg84o/bvWk3JvYeKO9Od1Vv8u+px1DNX7kBxAWvN7LlgeVYxZC3Tj+Vq5enElfEmDzZplNJMukVoH6M2/5GgQanXv3QaMluVTjvbgdJXq8kv9xV2C0/LgiiVvYxJ/id6ZkV6u14Bgge4IGPFIP9mUGpDWhoySPn70Nfcldbuvt5Kn3pIhpCVcLpPvwXkbKvzTnPW++t0dr3v2AjYSCRcznh4FREbAiEVyIHI2IG35GyV9uwfG95aXcpUu95L/VmPWw3oGa5Sg6TlYeFo+u/0szHDIyK3f1vIWm7lgedQtUjBc4RSWOZ310dvBZ00/XhowZnmA1FquUo7+9j5w1H4+ixmsWVmUT4QN8wSNOrV1u//vSsvcbFlUMunyKIIFXPIaMJi9sLcdWNYOiL3PYPRoV66fUh8sszr7/3LU1D8Bo4/IJ3AZ3bdCb7KXrt/ScCd6FC2nRwHxeL3JSGyARZ21L08/pafZRH6JpoJQZdFS70lN/Zfc5zmWtt5aduknulG+hzSjcrm9xsXfc5EbMDQ5a3DcaIFKBIz+toPN3A+TO8Dk4ZFfLSGDgFlGe7Zv5IE4AeML47J4uhrfmi+LSiZZHkUHixC8b/BeuIF0tw0YkU66QZtU16V1zx4cG1f9dulg0yLsa9Qx+we7hqynoyVkKuGC06OAeDx30Ovn4glVf9uBpmT/jrHqPqEN9HHXV/acMdz/balx3cwBY1/fZ/WrOIZ+EzDUZi44PYpZC8RDwEAOD/17LR5StSmdwSJg2DnrHz0vP9x+Nq7Ncmud59bv0b8nWOavAka3ZVHJoMujCBYIi4CBHDkBg4HlmEpnMXLbASsUyvUOFJL74nI6iqv+f7bZi/Xku98bf4dwuHsJGKrhguVRQEysYUUOiRkM+vS4Is9gjUojVHg6WOPsvjTbQyeNI7VT22nsj5/7AvHTot78lflOj6KTxRC8dtaEHgQy/KyNxhH0V7j+31oHhelHwhomtj8RrO2CtiFjbUePD++artfuy6KSQZZHESwAAyyP8uPu6TVLo8bHDEYfpWHiIuBxfQZi9SLQNWA8/fRbVdswCRcsjwL6qr1e2H8BIAd7cOzkhIqMmSLqIaA1WNzVreQ1Vhsw1JdFJRMsj+KJDVyrnTL3PIBnGtwHD/17DqsnfjvTDOK028Hs1/vV0qd1wLn9ufg1D4JFXDnLCwvaQpaaJVJm4SJXSUHUDJaUBkoEC4RAwACAPmqXjp2FisIBJKEivqqxpkTQKA0YpuFCY+OX5/ObAY8IGNCg9dR6kLpl9uIzqY3ds9j31xUDRUIFXrSEjJKAYb6he8CX69FR7oy8Dv7q4oq0oXHEPRiAFNq5P7PXR86AcBvqnn74S/0zIa61Pa3t5eP7sjmG3IDh5rSoPTZ3A7oIGLDCRt5nj1keRkk/RFTqb0LUxVmoOJod2pT37NfacB6/frVc1WvttabVN3cJF5weBcRGwICUq357wDY2TcCowT38i6NQsZuZ4FjZiVyNl9d2kdk2DmkEjG4zF5yLDfRHKMdsaPM2pO7xsz3E2IeKwkEjwWJC+3aR2kzJtScdMNwui0qYvQB0sTwKUiQfGg3ctpi9yDRT/7INFZVPobsFC2/7LGe/L6U2UxoyJANG13DB8ijABwIGRlf6jgvltk3A2Nn3PzMGi5onzusLzqzKipeWdlPVV9SEDKmA0X3mguVRgA8EDGgpvVlN0p4IGCcM6t9VudeGisWgrAgU8W1DRm7AaP3S7pdFJZw2Ekf0d4/MfA47AQOWjtraZO0o3dOm6XOO7uPbdjBT/deEisUgWBAoxmT5MN/FG7o1Xq4HoM6IL9lDDBMH1GkfnKVgsdb9LPWfTvdZxz61wULD2ofTj49N62Wney7CxWL4hQHo4caEXJZr7Ev3WyTG7XnaNykbh4quDylrQ8WyCxbSZTZK380M+j2L8XaYZVEJy6OAcqXXDQcjwJL1gMB5+x52L8a+D/rulz+nSlMty1G0ZyxKWC595j6kQztguAoXGqdHAai7bth/AS3bpTA4NPRejDVUIJ9msDjiad/k0Wc5uy/Rn5TR3HvhZllUwvIoQE/pviX2X6DVWaC1GgjULolKOrflxyjLpdZ2sIaKzsEiVFhby+woWEhfO2s/v/2JiGDhS7hlUfAvwsb7mY8/ZgYDvaSBJU+PqmyLLVLf9fy5ma0os/bRLAm6xz3GJ3czFwuzF4A6ZjCg4Si0p6fV3gaXJW3aYTv2PqPx/NmefvjLwUeJZQ0VLPs+N+uxxdG4DBcLAQNwh4CBO58Hkw8vg9/WJVFB7Mvbusx7//1c7md7tqHCctYi2qzSTMcWR8WyKGBSNQcjsERqalM/7AnWhq/qqmaQzYM+Zb1nK9aAsYbxXsua774/SypjcR0uLN8mCFHur//NE1bV37l9IuTxKarlyWsEjCbcU8s93ZXbpEcuz9iWXI8h9n1wrzb5+X7V5SjkbahJ5cE+nbjcLosCYMNq/wUQHUv8QuLhZLley9ye/57HPVooQ7gAwAZvjCa7PROW0cu6MiPI5u2jfTU14UPq98A5wgWAZwQMjEZj/TjtNxS3sxZrsPj4/u0QLOgyvbvQQHiYDOECmEDuyWsEDAxAfUBJ+8VO7uD6+Ye9pBgd4QKYgObRzgQMOFI1YGNp1JC0B+/VT+Q1DhQBPCFcAJPIDRg1S0kIGPBK62hN2q5rmsFCbIkPG5cxKsIFMBHNgFGLQRqENLXZmoBM23VJO1iII2BgNIQLAIc4ohaBiCz7I2DgguoyJgIGRkK4ACZTsv+CDd4I4LaNas/E0X7d0Kpnk/0RuQGD9naOsvGBcAFMiICBQYgPJmm/YXH60uTSNci12B/hApgUAQPBvWqTd+25pA3TfsPReJ/JY/2xPtXp8eGd5Z8DVBAugIkRMBCU26fUtF9zom1hEyp8f2na2SuUhy+EC2ByvAMDwVQPJi1mLxbaryXxYOH+G+MNrjd/CBcAeAcGorhsfzntmIAxjOmDBW0MXhEuADzjHRhwrstSKAKGO08ECyRcYz4RLgAU4x0YMFQ0mJSevVgEAgYDIDEqG7f7fZ12M7ctriu/CBcAXrDBG46IP6Hesg7ItOMmKm3hjx+/cRksStvajG2L68k3wgWAVwgYcKBpIKl1SIFEwKAtF1MJFV6DRa1Z2tUfP36T9V25zvoiXAB4g4CBHj7XsdneCssDCrYIGfe02sI2VHz/z/9K//quRm9Ta7BADIQLAIc4ohZW0mD78eGd2GDS4wloe7TntzTaQhJptoI+8jWCRSyECwCnOKIWWtIgMtWnxmAySsBgJuN1qPAULKzrRWIQPVJbWstjXyYcEOIf4QLAJQIGpBwNpLUGk6Vq26/kQGfGkKEdMJdgMxZbM59Stn52Zivi+nr2AgAgZx2gjbZREvXuBjcWoSKF4/V/7/7d2va7DgIl1+/vwpfY7/XiqF1otYVPD0banqN+nlER+0xnjgbTrW1rE9ykP66KNHv1+//+zX0kMMIFgFuaA7Tam6fVDR/3Sp+QrnVu+jJGo4CxKGwSHiVonLURzYC51vnH9zILNLT7m6un9BLh1Xs70p69gq2nx8N3ODy7IVx1/pKdu9eGflQudzfE0U7G8OR5aUfHOrFqp7kDtKViKYJF+7wqJ64pfWkAbhkstjTb75ZVu/AcNu4Cp2bATMs417qWHitolHnu8h+NdtWzDe3byLZ/tuh709/rOc4cNUwxcwEgm8cZDPi3XTveK1iUalnipzWLsXeyvEj1b+Z+jisWM1c5fVRNnyO9zKhkX4FGH3kwwBf9/Vd/a/d3mbEYCOECQBECBnJtQ8W3P/+dNeDTVNJ2F4E9RFYhY8vrJl6rgFlSvy0aQ8b28xW1L+0+0rr9/P2ff3XvFyCPcAGgWOkgrQQBI7ajE248BIukJmAsjcukeoQML/btYYRgsVU6GN8/oa8JsKO0p0/LiY/DFYeDxMZRtACqRHiHAPSl41iPjmVd695TsEhqXhApMSg+K6cR7b/n2g48LomzrIuzpT+15RK1La2fuXUZFPcI35i5AFAt9ykwT6HGUHJDX+u8x5PkXDWzbxKzGMm2LEeZ0ThrHxYBs6WtWcyW3g2mI+zxadX7QAfYIVwAMMH+C/8kngamUOE5WCTbGYzSkCEZlqMGjbv24j1gbmn2N2enCe5J7fFZHLUjy2Vx8GPIo2hLRWzsNcdmos1dO9GuE8/t1OqIzxy15cQ1VW9b5lEGk3u1n9uijXgdKJ5J7cGyLUiNFaTL+u640yPSbcq6/ZTuu9Ic5+XcD7THmTMGKmYuADSzeEkZ/NmHiqVwBsCT2kMKJJdKnbka1EsOHFtnrrahYnHSFmpmTBeBct0vg+rZR2q1n9z24nHfFXQRLgCIIGDM4egpXNTZir3aZVLLrlws27aHja0jzFzt7cv1bhCes5+gtI9cDNqSZvuJtCwOsggXAMQQMMZzNViKPltxJH2XlkGR1cCwp3278NwWJPqaXiEuYlvqsSwOvhAuAIjSfAcG9OWuUV4GCxV7LbMYSa/ZDC1ns1ZLgLZg8TAj59rxvPyu1YgzWKhDuAAgjiNq/ZHYVDhDqNjazmIsjd97X/4R2n3NIRaeafY3JddXxOV3ZzRnsLg/xBX2tKhev8cLngroaClXiToZqV41v4vG7+aaOrZ92dzs5aMdrnoPpEpmrRaH7SH3GvZ0ip9kv2PVfs6+c+13aS2D3v+9xGcYDTMXAFSwPCouAsWx/UzGIlw+dwPV1sFjy0B4pFkriSVGUicgSSy/S67qt+a75raX2WY0cY9wAUANASOG7WB5YZBwa1s+lgMr6/Pyo4XM0v7mqDzPBuGa+wkkl9+d0Wg7hAqcIVwAUEXA8GMfIhLqpt7RbMYSuExnn7Xq+cIzi5DRSqN9cI8YT4hwcXZDnB3l4g91cmw79e/Z6PXHzVvPvmyjhI3RZq0klxkdsRgEewusVoGzZ//LvVuW+w3dAABEdzR4sRwszjhrJRkEPMwmWIUNlkmiFeECAIAOLJ+WzjpAbHnq7n2JmFb7IUygFeECAAAMr3QwziAbqEO4AAAAANBuWZb/A3Q6aoJCVSM4AAAAAElFTkSuQmCC",
    "PNG",
    20,
    10,
    50,
    10,
  );
  // Texto principal
  doc.setFontSize(12);
  doc.text(`N.: ${String(response.code).padStart(5, "0") || "-"}`, 20, 30);
  doc.setFontSize(18);
  doc.text(`${response.event.title || "-"}`, 20, 40);

  doc.setFontSize(12);
  doc.text(`${response.order.ticketType.title || "-"}`, 20, 48);
  doc.text(`Fecha:  ${formattedDate}`, 20, 53);
  doc.text(`Dirección: ${response.event.address || "-"}`, 20, 58);
  doc.text(
    `Lugar: ${response.event.venue || response.event.city || "-"}`,
    20,
    63,
  );

  // Agregar imagen QR al PDF (posición x: 140, y: 30, tamaño: 50x50)
  doc.addImage(qrCodeBase64, "PNG", 20, 68, 40, 40);

  // Descargar PDF
  doc.save(`ticket-${ticketId}.pdf`);
};

export async function updateProducerDetailsAction(
  producerId: string,
  data: {
    name: string;
    email: string;
    phone?: string;
    state?: string;
    city?: string;
    website?: string;
    logo?: string;
    logoPublicId?: string | null;
  },
) {
  const session = await requirePermission("settings:producer");
  if (!session.user.isSuperAdmin && session.user.producerId !== producerId) {
    throw new UserError("No autorizado.");
  }
  await updateProducer(producerId, data);
  revalidatePath("/dashboard/configuracion/productora");
}

export async function updateProducerConfigurationAction(
  producerId: string,
  data: {
    serviceCharge?: number;
    maxValidatorsPerEvent?: number;
    maxInvitesPerEvent?: number;
  },
) {
  // Limits and service charge are set by the platform, not by the producer.
  const session = await requireUser();
  if (!session.user.isSuperAdmin) throw new UserError("No autorizado.");
  await updateProducerConfiguration(producerId, data);
  revalidatePath("/dashboard/configuracion/productora");
}

// ─── TICKET STOCK ACTIONS ─────────────────────────────────────────────────────

export async function purchaseStockPackageAction(
  producerId: string,
  quantity: number,
  notes?: string,
) {
  // La productora sale de la sesión: el producerId del cliente solo se acepta
  // si coincide (evita crear paquetes a nombre de otra productora).
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  if (!can(session.user, "ticket-stock:view")) throw new UserError("No autorizado.");
  if (!session.user.producerId || session.user.producerId !== producerId) {
    throw new UserError("No autorizado.");
  }

  // Validar que las variables de MP estén configuradas antes de crear cualquier registro
  if (!process.env.MP_EYTICKETS_ACCESS_TOKEN) {
    throw new UserError(
      "El sistema de pagos no está configurado. Contactá al administrador.",
    );
  }
  if (!process.env.MP_SITE_URL || !process.env.MP_SITE_URL.startsWith("http")) {
    throw new UserError(
      "La URL del sitio no está configurada correctamente. Contactá al administrador.",
    );
  }

  // Calcular el precio server-side para evitar manipulación desde el cliente
  const unitPrice = getUnitPriceForQuantity(quantity);

  // Crear el paquete en estado PENDING antes de iniciar el pago
  const pkg = await TicketStock.createPendingStockPackage({
    producerId,
    quantity,
    unitPrice,
    notes,
  });

  try {
    const totalPrice = quantity * unitPrice;
    const checkoutUrl = await createStockPurchasePreference(
      pkg.id,
      quantity,
      totalPrice,
    );
    return checkoutUrl;
  } catch (error) {
    console.error(error);
    // Si falla la creación de la preferencia, eliminar el paquete pendiente
    await prisma.stockPackage.delete({ where: { id: pkg.id } });
    throw new UserError("No se pudo iniciar el proceso de pago. Intentá de nuevo.");
  }
}

export async function assignMemberAllocationAction(
  producerId: string,
  userId: string,
  quantity: number,
) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  assertProducerOperational(session.user);
  if (session.user.producerId !== producerId) {
    throw new UserError("No autorizado.");
  }

  const member = await prisma.producerMember.findFirst({
    where: { userId, producerId },
  });
  if (!member) {
    throw new UserError("El usuario no pertenece a esta productora.");
  }

  await TicketStock.upsertMemberStockAllocation({
    producerId,
    userId,
    quantity,
  });
  revalidatePath("/dashboard/ticket-stock");
}

export async function getSoldTicketsPaginatedAction(
  eventId: string,
  page: number,
  pageSize: number,
  search?: string,
  onlyInvitations?: boolean,
  excludeInvitations?: boolean,
  excludeCanceled?: boolean,
  onlyCanceled?: boolean,
) {
  await requireEventAccess(eventId, "events:view");
  return serialize(
    await TicketOrders.getSoldTicketsPaginated(eventId, {
      page,
      pageSize,
      search,
      onlyInvitations,
      excludeInvitations,
      excludeCanceled,
      onlyCanceled,
    }),
  );
}

export async function getAllTicketsForExportAction(eventId: string) {
  await requireEventAccess(eventId, "events:view");
  return serialize(await TicketOrders.getAllTicketsForExport(eventId));
}

export async function getSoldTicketsPaginatedValidatorAction(
  eventId: string,
  sessionId: string,
  page: number,
  pageSize: number,
  search?: string,
  onlyInvitations?: boolean,
  excludeInvitations?: boolean,
  onlyValidatedBySession?: boolean,
) {
  const session = await ValidatorToken.getActiveSession(sessionId);
  if (!session || session.eventId !== eventId) {
    throw new UserError("Sesión inválida o sin acceso a este evento");
  }
  return serialize(
    await TicketOrders.getSoldTicketsPaginated(eventId, {
      page,
      pageSize,
      search,
      onlyInvitations,
      excludeInvitations,
      validatedBySessionId: onlyValidatedBySession ? sessionId : undefined,
    }),
  );
}

export async function getAllTicketsForExportValidatorAction(
  eventId: string,
  sessionId: string,
) {
  const session = await ValidatorToken.getActiveSession(sessionId);
  if (!session || session.eventId !== eventId) {
    throw new UserError("Sesión inválida o sin acceso a este evento");
  }
  return serialize(await TicketOrders.getAllTicketsForExport(eventId));
}

export async function removeMemberAllocationAction(userId: string) {
  const session = await getSession();
  if (!session?.user?.id) throw new UserError("No autorizado.");
  assertProducerOperational(session.user);

  const existing = await TicketStock.getMemberStockAllocation(userId);
  if (!existing || existing.producerId !== session.user.producerId) {
    throw new UserError("No autorizado.");
  }

  await TicketStock.removeMemberStockAllocation(userId);
  revalidatePath("/dashboard/ticket-stock");
}

/** Fetcher of the sidebar "Disponibles" widget (hooks/use-producer-stock-summary.ts). */
export async function getProducerStockAvailableAction(): Promise<number | null> {
  const session = await getSession();
  if (!session?.user?.producerId) return null;
  return TicketStock.getProducerAvailableStock(session.user.producerId);
}

export async function getActiveFeaturedEvents() {
  return getActiveFeaturedEventsForCarousel();
}

// ─────────────────────────────────────────────
// VENUE ACTIONS
// ─────────────────────────────────────────────

export async function getVenuesForProducer() {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  return serialize(
    await Venues.getVenuesByProducerId(session.user.producerId)
  );
}

export async function getVenueByIdAction(venueId: string) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  const venue = await Venues.getVenueById(venueId);
  if (!venue || venue.producerId !== session.user.producerId) {
    throw new UserError("Venue no encontrado o sin acceso.");
  }
  return serialize(venue);
}

export async function createVenueAction(data: {
  name: string;
  description?: string;
  widthCells?: number;
  heightCells?: number;
}) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  assertProducerOperational(session.user);
  const venue = await Venues.createVenue({
    ...data,
    producerId: session.user.producerId,
  });
  revalidatePath("/dashboard/venues");
  return serialize(venue);
}

export async function updateVenueAction(
  venueId: string,
  data: Partial<{
    name: string;
    description: string;
    widthCells: number;
    heightCells: number;
  }>
) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  assertProducerOperational(session.user);
  const venue = await Venues.getVenueById(venueId);
  if (!venue || venue.producerId !== session.user.producerId) {
    throw new UserError("Venue no encontrado o sin acceso.");
  }
  const updated = await Venues.updateVenue(venueId, data);
  revalidatePath("/dashboard/venues");
  revalidatePath(`/dashboard/venues/${venueId}/edit`);
  return serialize(updated);
}

export async function saveVenueMapAction(
  venueId: string,
  sectors: VenueSector[],
  elements: VenueElement[]
) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  assertProducerOperational(session.user);
  const venue = await Venues.getVenueById(venueId);
  if (!venue || venue.producerId !== session.user.producerId) {
    throw new UserError("Venue no encontrado o sin acceso.");
  }
  await Venues.saveVenueMap(venueId, sectors, elements);
  revalidatePath(`/dashboard/venues/${venueId}/edit`);
}

export async function deleteVenueAction(venueId: string) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  assertProducerOperational(session.user);
  const venue = await Venues.getVenueById(venueId);
  if (!venue || venue.producerId !== session.user.producerId) {
    throw new UserError("Venue no encontrado o sin acceso.");
  }
  await Venues.deleteVenue(venueId);
  revalidatePath("/dashboard/venues");
}

// ─────────────────────────────────────────────
// EVENT-VENUE ACTIONS
// ─────────────────────────────────────────────

export async function assignVenueToEventAction(
  eventId: string,
  venueId: string
) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  assertProducerOperational(session.user);
  const venue = await Venues.getVenueById(venueId);
  if (!venue || venue.producerId !== session.user.producerId) {
    throw new UserError("Venue no encontrado o sin acceso.");
  }
  const eventVenue = await Venues.assignVenueToEvent(eventId, venueId);
  // Mark event as using a seating map — changes the purchase flow
  await prisma.event.update({
    where: { id: eventId },
    data: { hasVenueMap: true },
  });
  revalidatePath(`/dashboard/evento/${eventId}/mapa`);
  revalidatePath(`/dashboard/evento/${eventId}`);
  return serialize(eventVenue);
}

export async function updateEventSectorMappingsAction(
  eventVenueId: string,
  eventId: string,
  mappings: Array<{ venueSectorId: string; ticketTypeId: string }>
) {
  await requireEventVenueAccess(eventVenueId, eventId, "events:edit");
  await Venues.updateEventSectorMappings(eventVenueId, mappings);
  revalidatePath(`/dashboard/evento/${eventId}/mapa`);
}

export async function removeVenueFromEventAction(
  eventVenueId: string,
  eventId: string
) {
  await requireEventVenueAccess(eventVenueId, eventId, "events:edit");
  await Venues.removeVenueFromEvent(eventVenueId);
  // Revert the flag — event returns to traditional purchase flow
  await prisma.event.update({
    where: { id: eventId },
    data: { hasVenueMap: false },
  });
  revalidatePath(`/dashboard/evento/${eventId}/mapa`);
  revalidatePath(`/dashboard/evento/${eventId}`);
}

// ─────────────────────────────────────────────
// SEAT ACTIONS
// ─────────────────────────────────────────────

export async function generateSeatsAction(
  eventVenueId: string,
  eventId: string
) {
  const session = await getSession();
  if (!session?.user?.producerId) throw new UserError("Sin productora asignada.");
  assertProducerOperational(session.user);

  await Seats.releaseExpiredHolds();
  const result = await Seats.generateSeatsForEventVenue(
    eventVenueId,
    session.user.id,
    session.user.producerId
  );

  // Auto-sync TicketType.quantity for each mapped sector (already done inside generateSeatsForEventVenue)
  void eventId; // used for revalidatePath below

  revalidatePath(`/dashboard/evento/${eventId}/mapa`);
  return result;
}

export async function regenerateSeatsAction(
  eventVenueId: string,
  eventId: string
) {
  // Ownership BEFORE deleting (it used to delete any eventVenueId).
  await requireEventVenueAccess(eventVenueId, eventId, "events:edit");
  await Seats.deleteSeatsByEventVenue(eventVenueId);
  return generateSeatsAction(eventVenueId, eventId);
}

export async function holdSeatAction(seatId: string) {
  await Seats.releaseExpiredHolds();
  const seat = await Seats.holdSeat(seatId);

  // Resolve ticketTypeId from the sector mapping for this seat
  const mapping = await prisma.eventSectorMapping.findUnique({
    where: {
      eventVenueId_venueSectorId: {
        eventVenueId: seat.eventVenueId,
        venueSectorId: seat.venueSectorId,
      },
    },
    select: { ticketTypeId: true },
  });

  return serialize({ ...seat, ticketTypeId: mapping?.ticketTypeId ?? null });
}

export async function releaseSeatAction(seatId: string) {
  await Seats.releaseSeat(seatId);
}

