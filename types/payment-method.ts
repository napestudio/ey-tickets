import type {
  MercadoPagoAccountStatus,
  PaymentMethod,
} from "@prisma/client";

export type MercadoPagoAccountSummary = {
  nickname: string | null;
  email: string | null;
  liveMode: boolean;
  status: MercadoPagoAccountStatus;
  expiresAt: Date;
};

/**
 * Estado de un método DIGITAL respecto de MercadoPago:
 * - linked: cuenta vinculada por OAuth y activa.
 * - needs_reconnect: la vinculación se cayó (token revocado/vencido).
 * - manual_token: token cargado a mano, se usa porque OAuth no está configurado.
 * - unlinked: no se puede cobrar (sin vincular, o token manual con OAuth activo).
 */
export type MercadoPagoLinkState =
  | "linked"
  | "needs_reconnect"
  | "manual_token"
  | "unlinked";

/**
 * PaymentMethod sin secretos. Es lo ÚNICO que puede viajar al cliente:
 * nunca mandar `apiKey` ni tokens al browser.
 */
export type SafePaymentMethod = Omit<PaymentMethod, "apiKey"> & {
  hasManualToken: boolean;
  mercadoPagoAccount: MercadoPagoAccountSummary | null;
  /** Solo relevante para type === "DIGITAL". */
  mercadoPagoLinkState: MercadoPagoLinkState | null;
};
