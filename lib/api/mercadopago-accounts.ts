import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";
import { isMercadoPagoOAuthEnabled } from "./mercadopago-config";
import {
  MercadoPagoAuthError,
  refreshTokens,
  type MercadoPagoTokens,
  type MercadoPagoUserInfo,
} from "./mercadopago-oauth";

/**
 * Cuentas de MercadoPago vinculadas por OAuth.
 *
 * Este es el ÚNICO módulo que lee o escribe tokens de MercadoPago (tanto los
 * OAuth cifrados como el `apiKey` manual legacy). Cualquier otra query que
 * vuelva al cliente debe usar `MP_ACCOUNT_DISPLAY_SELECT` u omitir `apiKey`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** El checkout refresca "lazy" si al token le queda menos que esto. */
const LAZY_REFRESH_THRESHOLD_MS = DAY_MS;
/** El cron refresca por adelantado las cuentas que vencen dentro de este plazo. */
const CRON_REFRESH_THRESHOLD_MS = 30 * DAY_MS;

/** Campos seguros para mostrar en el dashboard (sin tokens). */
export const MP_ACCOUNT_DISPLAY_SELECT = {
  nickname: true,
  email: true,
  liveMode: true,
  status: true,
  expiresAt: true,
} satisfies Prisma.MercadoPagoAccountSelect;

export type SellerCredentials = {
  accessToken: string;
  /** collector_id esperado en los pagos. null para tokens manuales legacy. */
  mpUserId: string | null;
  accountId: string | null;
};

type CredentialPurpose =
  /** Crear una preferencia nueva: el método tiene que estar habilitado y vinculado. */
  | "checkout"
  /** Consultar un pago ya iniciado: se acepta lo que haya para no perder pagos en vuelo. */
  | "webhook";

export async function getSellerAccessToken(
  paymentMethodId: string,
  purpose: CredentialPurpose,
): Promise<SellerCredentials | null> {
  const method = await prisma.paymentMethod.findUnique({
    where: { id: paymentMethodId },
    select: {
      type: true,
      enabled: true,
      apiKey: true,
      mercadoPagoAccount: {
        select: {
          id: true,
          status: true,
          accessTokenEnc: true,
          expiresAt: true,
          mpUserId: true,
        },
      },
    },
  });

  if (!method || method.type !== "DIGITAL") return null;
  if (purpose === "checkout" && !method.enabled) return null;

  const account = method.mercadoPagoAccount;
  if (account) {
    if (purpose === "checkout" && account.status !== "ACTIVE") return null;

    let accessTokenEnc = account.accessTokenEnc;
    const remaining = account.expiresAt.getTime() - Date.now();
    if (account.status === "ACTIVE" && remaining < LAZY_REFRESH_THRESHOLD_MS) {
      const refreshed = await refreshAccount(account.id, LAZY_REFRESH_THRESHOLD_MS);
      if (refreshed) {
        accessTokenEnc = refreshed.accessTokenEnc;
      } else if (purpose === "checkout" || remaining <= 0) {
        return null;
      }
    }

    return {
      accessToken: decryptSecret(accessTokenEnc),
      mpUserId: account.mpUserId,
      accountId: account.id,
    };
  }

  // Sin cuenta vinculada: token manual legacy. Con OAuth activo ya no se usa
  // para cobrar (re-vinculación forzada), pero el webhook lo sigue aceptando
  // para no perder pagos de preferencias creadas antes de activar OAuth.
  if (!method.apiKey) return null;
  if (purpose === "checkout" && isMercadoPagoOAuthEnabled()) return null;
  return { accessToken: method.apiKey, mpUserId: null, accountId: null };
}

type LockedAccountRow = {
  id: string;
  status: string;
  accessTokenEnc: string;
  refreshTokenEnc: string;
  expiresAt: Date;
};

/**
 * Refresca los tokens de una cuenta. Toma un lock de fila (`FOR UPDATE`) para
 * que dos requests concurrentes no usen el mismo refresh token (MP lo invalida
 * al primer uso). Si otro proceso ya lo refrescó mientras esperábamos el lock,
 * devuelve el token vigente sin volver a llamar a MP.
 */
export async function refreshAccount(
  accountId: string,
  minRemainingMs: number,
): Promise<{ accessTokenEnc: string } | null> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT "id", "status", "accessTokenEnc", "refreshTokenEnc", "expiresAt"
          FROM "mercadopago_accounts"
          WHERE "id" = ${accountId}
          FOR UPDATE`;
        const row = rows[0];
        if (!row || row.status !== "ACTIVE") return null;

        if (new Date(row.expiresAt).getTime() - Date.now() >= minRemainingMs) {
          return { accessTokenEnc: row.accessTokenEnc };
        }

        const tokens = await refreshTokens(decryptSecret(row.refreshTokenEnc));
        const accessTokenEnc = encryptSecret(tokens.accessToken);
        await tx.mercadoPagoAccount.update({
          where: { id: accountId },
          data: {
            accessTokenEnc,
            refreshTokenEnc: encryptSecret(tokens.refreshToken),
            publicKey: tokens.publicKey,
            liveMode: tokens.liveMode,
            expiresAt: tokens.expiresAt,
            lastRefreshedAt: new Date(),
            lastError: null,
          },
        });
        return { accessTokenEnc };
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (error instanceof MercadoPagoAuthError) {
      await markAccountNeedsReconnect(accountId, error.message);
      return null;
    }
    await prisma.mercadoPagoAccount
      .update({
        where: { id: accountId },
        data: { lastError: error instanceof Error ? error.message : String(error) },
      })
      .catch(() => undefined);
    throw error;
  }
}

/** El SDK rechaza con el JSON de error de MP (`{ status: 401, ... }`). */
export function isMercadoPagoUnauthorizedError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error as { status: unknown }).status === 401
  );
}

export async function markAccountNeedsReconnect(accountId: string, reason: string) {
  await prisma.mercadoPagoAccount.update({
    where: { id: accountId },
    data: { status: "NEEDS_RECONNECT", lastError: reason.slice(0, 500) },
  });
}

/** Usado por el cron diario: refresca por adelantado las cuentas por vencer. */
export async function refreshExpiringAccounts() {
  const accounts = await prisma.mercadoPagoAccount.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: { lt: new Date(Date.now() + CRON_REFRESH_THRESHOLD_MS) },
    },
    select: { id: true },
  });

  let refreshed = 0;
  let failed = 0;
  for (const { id } of accounts) {
    try {
      const result = await refreshAccount(id, CRON_REFRESH_THRESHOLD_MS);
      if (result) refreshed++;
      else failed++;
    } catch (error) {
      failed++;
      console.error("[MP OAuth] Error refrescando cuenta", id, error);
    }
  }
  return { total: accounts.length, refreshed, failed };
}

export type LinkAccountInput = {
  userId: string;
  producerId: string;
  tokens: MercadoPagoTokens;
  user: MercadoPagoUserInfo;
  name: string | null;
  commissionPercentage: number | null;
  reconnectPaymentMethodId: string | null;
};

export type LinkAccountResult =
  | { ok: true; paymentMethodId: string }
  | { ok: false; reason: "not_found" | "different_account" | "already_linked" };

/**
 * Guarda la cuenta vinculada después del callback OAuth.
 * - Reconexión: actualiza la cuenta del método indicado. Rechaza si la cuenta
 *   de MP es distinta a la que ya tenía (evita desviar la plata de un evento
 *   en venta sin que nadie lo note).
 * - Misma cuenta de MP ya vinculada en la productora: solo renueva tokens.
 * - Cuenta nueva: crea el PaymentMethod DIGITAL + la cuenta.
 * `producerId`/`userId` siempre vienen de la sesión del servidor.
 */
export async function upsertLinkedAccount(
  input: LinkAccountInput,
): Promise<LinkAccountResult> {
  const { userId, producerId, tokens, user } = input;
  const now = new Date();
  const tokenData = {
    accessTokenEnc: encryptSecret(tokens.accessToken),
    refreshTokenEnc: encryptSecret(tokens.refreshToken),
    publicKey: tokens.publicKey,
    liveMode: tokens.liveMode,
    expiresAt: tokens.expiresAt,
    nickname: user.nickname,
    email: user.email,
    status: "ACTIVE" as const,
    lastRefreshedAt: now,
    lastError: null,
    connectedById: userId,
  };
  const accountKey = {
    producerId_mpUserId: { producerId, mpUserId: tokens.mpUserId },
  };

  return prisma.$transaction(async (tx): Promise<LinkAccountResult> => {
    const sameAccount = await tx.mercadoPagoAccount.findUnique({
      where: accountKey,
      select: { paymentMethodId: true },
    });

    if (input.reconnectPaymentMethodId) {
      const method = await tx.paymentMethod.findFirst({
        where: { id: input.reconnectPaymentMethodId, producerId, type: "DIGITAL" },
        select: { id: true, mercadoPagoAccount: { select: { mpUserId: true } } },
      });
      if (!method) return { ok: false, reason: "not_found" };
      if (
        method.mercadoPagoAccount &&
        method.mercadoPagoAccount.mpUserId !== tokens.mpUserId
      ) {
        return { ok: false, reason: "different_account" };
      }
      if (sameAccount && sameAccount.paymentMethodId !== method.id) {
        return { ok: false, reason: "already_linked" };
      }

      await tx.mercadoPagoAccount.upsert({
        where: { paymentMethodId: method.id },
        create: {
          paymentMethodId: method.id,
          producerId,
          mpUserId: tokens.mpUserId,
          ...tokenData,
        },
        update: tokenData,
      });
      await tx.paymentMethod.update({
        where: { id: method.id },
        data: { apiKey: null },
      });
      return { ok: true, paymentMethodId: method.id };
    }

    if (sameAccount) {
      await tx.mercadoPagoAccount.update({ where: accountKey, data: tokenData });
      return { ok: true, paymentMethodId: sameAccount.paymentMethodId };
    }

    const method = await tx.paymentMethod.create({
      data: {
        type: "DIGITAL",
        name: input.name || user.nickname || user.email || "MercadoPago",
        producerId,
        creatorId: userId,
        enabled: true,
        commissionPercentage: input.commissionPercentage,
      },
      select: { id: true },
    });
    await tx.mercadoPagoAccount.create({
      data: {
        paymentMethodId: method.id,
        producerId,
        mpUserId: tokens.mpUserId,
        ...tokenData,
      },
    });
    return { ok: true, paymentMethodId: method.id };
  });
}

export async function unlinkMercadoPagoAccount(
  paymentMethodId: string,
  producerId: string,
) {
  await prisma.mercadoPagoAccount.deleteMany({
    where: { paymentMethodId, producerId },
  });
}

/**
 * Filtro de Prisma para métodos DIGITAL con los que se puede cobrar hoy.
 * Lo usan las queries del checkout para no mostrar MercadoPago si la cuenta
 * no está vinculada/activa.
 */
export function chargeableDigitalPaymentMethodWhere(): Prisma.PaymentMethodWhereInput {
  const linked: Prisma.PaymentMethodWhereInput = {
    mercadoPagoAccount: { is: { status: "ACTIVE" } },
  };
  return {
    type: "DIGITAL",
    enabled: true,
    ...(isMercadoPagoOAuthEnabled()
      ? linked
      : { OR: [linked, { apiKey: { not: null } }] }),
  };
}

/**
 * Filtro para la relación `eventPayments` del checkout: deja pasar todos los
 * métodos no-DIGITAL y solo los DIGITAL cobrables.
 */
export function checkoutEventPaymentsWhere(): Prisma.EventPaymentWhereInput {
  return {
    OR: [
      { paymentMethod: { type: { not: "DIGITAL" } } },
      { paymentMethod: chargeableDigitalPaymentMethodWhere() },
    ],
  };
}
