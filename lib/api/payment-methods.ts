import { revalidatePath } from "next/cache";
import { PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { isMercadoPagoOAuthEnabled } from "./mercadopago-config";
import {
  MP_ACCOUNT_DISPLAY_SELECT,
  chargeableDigitalPaymentMethodWhere,
} from "./mercadopago-accounts";
import type {
  MercadoPagoAccountSummary,
  MercadoPagoLinkState,
  SafePaymentMethod,
} from "@/types/payment-method";

interface AssignPaymentMethodsInput {
  eventId: string;
  paymentMethodIds: string[];
}

const SAFE_INCLUDE = {
  mercadoPagoAccount: { select: MP_ACCOUNT_DISPLAY_SELECT },
} satisfies Prisma.PaymentMethodInclude;

type PaymentMethodWithAccount = PaymentMethod & {
  mercadoPagoAccount: MercadoPagoAccountSummary | null;
};

function computeLinkState(
  method: PaymentMethodWithAccount,
  oauthEnabled: boolean,
): MercadoPagoLinkState | null {
  if (method.type !== "DIGITAL") return null;
  if (method.mercadoPagoAccount) {
    return method.mercadoPagoAccount.status === "ACTIVE"
      ? "linked"
      : "needs_reconnect";
  }
  if (method.apiKey && !oauthEnabled) return "manual_token";
  return "unlinked";
}

/** Saca los secretos de un PaymentMethod antes de mandarlo al cliente. */
export function toSafePaymentMethod(
  method: PaymentMethodWithAccount,
  oauthEnabled = isMercadoPagoOAuthEnabled(),
): SafePaymentMethod {
  const { apiKey, ...rest } = method;
  return {
    ...rest,
    hasManualToken: Boolean(apiKey),
    mercadoPagoLinkState: computeLinkState(method, oauthEnabled),
  };
}

function toSafeList(methods: PaymentMethodWithAccount[]): SafePaymentMethod[] {
  const oauthEnabled = isMercadoPagoOAuthEnabled();
  return methods.map((m) => toSafePaymentMethod(m, oauthEnabled));
}

export async function createPaymentMethod(
  data: Prisma.PaymentMethodUncheckedCreateInput,
): Promise<SafePaymentMethod> {
  const method = await prisma.paymentMethod.create({
    data,
    include: SAFE_INCLUDE,
  });
  return toSafePaymentMethod(method);
}

export async function updatePaymentMethod(
  data: Prisma.PaymentMethodUncheckedUpdateInput,
  paymentMethodId: string,
): Promise<SafePaymentMethod> {
  const method = await prisma.paymentMethod.update({
    where: { id: paymentMethodId },
    data,
    include: SAFE_INCLUDE,
  });
  return toSafePaymentMethod(method);
}

/** Datos mínimos para chequear permisos sobre un método (sin secretos). */
export async function getPaymentMethodOwnership(paymentMethodId: string) {
  return prisma.paymentMethod.findUnique({
    where: { id: paymentMethodId },
    select: { id: true, type: true, producerId: true, creatorId: true },
  });
}

export async function getSafePaymentMethodById(
  paymentMethodId: string,
  producerId: string,
): Promise<SafePaymentMethod | null> {
  const method = await prisma.paymentMethod.findFirst({
    where: { id: paymentMethodId, producerId },
    include: SAFE_INCLUDE,
  });
  return method ? toSafePaymentMethod(method) : null;
}

export async function getPaymentMethodsByProducerId(
  producerId: string,
): Promise<SafePaymentMethod[]> {
  const methods = await prisma.paymentMethod.findMany({
    where: { producerId },
    orderBy: { createdAt: "asc" },
    include: SAFE_INCLUDE,
  });
  return toSafeList(methods);
}

export async function getPaymentMethodsByCreatorId(
  creatorId: string,
  producerId: string,
): Promise<SafePaymentMethod[]> {
  const methods = await prisma.paymentMethod.findMany({
    where: { creatorId, producerId },
    orderBy: { createdAt: "asc" },
    include: SAFE_INCLUDE,
  });
  return toSafeList(methods);
}

export async function assignPaymentMethodsToEvent({
  eventId,
  paymentMethodIds,
}: AssignPaymentMethodsInput) {
  if (!eventId || paymentMethodIds.length === 0) {
    throw new Error("Faltan datos para asociar métodos de pago");
  }

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, producerId: true },
  });
  if (!event) {
    throw new Error("Evento no encontrado");
  }

  // Solo métodos de la misma productora que el evento
  const methods = await prisma.paymentMethod.findMany({
    where: { id: { in: paymentMethodIds }, producerId: event.producerId },
    select: { id: true, type: true },
  });

  if (methods.length !== paymentMethodIds.length) {
    throw new Error("Algunos métodos de pago no existen");
  }

  const existingLinks = await prisma.eventPayment.findMany({
    where: { eventId },
    select: { paymentMethodId: true },
  });

  const existingIds = new Set(existingLinks.map((e) => e.paymentMethodId));
  const newMethods = methods.filter((m) => !existingIds.has(m.id));

  // Solo se permite un método DIGITAL y un método TRANSFER por evento (CASH no tiene este límite)
  const singleInstanceTypes = ["DIGITAL", "TRANSFER"] as const;
  for (const type of singleInstanceTypes) {
    const existing = await prisma.eventPayment.findFirst({
      where: { eventId, paymentMethod: { type } },
    });

    const newCount = newMethods.filter((m) => m.type === type).length;
    const label = type === "DIGITAL" ? "DIGITAL" : "de transferencia";

    if (existing && newCount > 0) {
      throw new Error(`Ya hay un método ${label} asignado a este evento`);
    }

    if (!existing && newCount > 1) {
      throw new Error(`Solo se puede asignar un método de pago ${label} por evento`);
    }
  }

  await prisma.eventPayment.createMany({
    data: newMethods.map((m) => ({
      eventId,
      paymentMethodId: m.id,
    })),
  });

  revalidatePath(`/dashboard/events/${eventId}`);
  return { success: true };
}

type UnassignInput = {
  eventId: string;
  paymentMethodId: string;
};

export async function unassignPaymentMethodFromEvent({
  eventId,
  paymentMethodId,
}: UnassignInput) {
  if (!eventId || !paymentMethodId) {
    throw new Error("Faltan datos para desasignar el método de pago");
  }

  const existing = await prisma.eventPayment.findFirst({
    where: { eventId, paymentMethodId },
  });

  if (!existing) {
    throw new Error("La relación evento - método de pago no existe");
  }

  await prisma.eventPayment.delete({ where: { id: existing.id } });

  revalidatePath(`/dashboard/events/${eventId}`);
  return { success: true };
}

export type SafeEventPayment = {
  id: string;
  eventId: string;
  paymentMethodId: string;
  paymentMethod: SafePaymentMethod;
};

/** Métodos asignados a un evento, sin secretos (para el dashboard). */
export async function getSafeEventPayments(
  eventId: string,
): Promise<SafeEventPayment[]> {
  const eventPayments = await prisma.eventPayment.findMany({
    where: { eventId },
    include: { paymentMethod: { include: SAFE_INCLUDE } },
  });
  const oauthEnabled = isMercadoPagoOAuthEnabled();
  return eventPayments.map((ep) => ({
    id: ep.id,
    eventId: ep.eventId,
    paymentMethodId: ep.paymentMethodId,
    paymentMethod: toSafePaymentMethod(ep.paymentMethod, oauthEnabled),
  }));
}

/** Método DIGITAL con el que hoy se puede cobrar en un evento (o null). */
export async function getChargeableDigitalPaymentMethodIdByEvent(
  eventId: string,
): Promise<string | null> {
  const result = await prisma.eventPayment.findFirst({
    where: { eventId, paymentMethod: chargeableDigitalPaymentMethodWhere() },
    select: { paymentMethodId: true },
  });
  return result?.paymentMethodId ?? null;
}

/**
 * true si el evento tiene asignado un método DIGITAL con el que no se puede
 * cobrar (cuenta sin vincular o que requiere reconexión).
 */
export async function hasUnchargeableDigitalMethod(eventId: string) {
  const [assigned, chargeable] = await Promise.all([
    prisma.eventPayment.findFirst({
      where: { eventId, paymentMethod: { type: "DIGITAL", enabled: true } },
      select: { id: true },
    }),
    getChargeableDigitalPaymentMethodIdByEvent(eventId),
  ]);
  return Boolean(assigned) && !chargeable;
}

export async function getCashPaymentMethodIdByEvent(
  eventId: string
): Promise<string | null> {
  const result = await prisma.eventPayment.findFirst({
    where: { eventId, paymentMethod: { type: "CASH" } },
    select: { paymentMethodId: true },
  });
  return result?.paymentMethodId ?? null;
}

export async function deletePaymentMethodAction(paymentMethodId: string) {
  if (!paymentMethodId) {
    throw new Error("Falta el ID del método de pago");
  }

  const linkedToEvent = await prisma.eventPayment.findFirst({
    where: { paymentMethodId },
  });

  if (linkedToEvent) {
    return {
      error:
        "No se puede eliminar: el método está asignado a uno o más eventos",
    };
  }

  await prisma.paymentMethod.delete({ where: { id: paymentMethodId } });

  revalidatePath("/dashboard/payment-methods");
  return { success: true };
}
