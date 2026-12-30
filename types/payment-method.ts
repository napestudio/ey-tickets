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
 * - unlinked: sin cuenta vinculada, no se puede cobrar.
 * (El modo de Access Token manual se eliminó el 2026-12-29.)
 */
export type MercadoPagoLinkState = "linked" | "needs_reconnect" | "unlinked";

/**
 * PaymentMethod con solo los datos visibles de la cuenta de MercadoPago. Es lo
 * ÚNICO que puede viajar al cliente: nunca mandar tokens (`*Enc`) al browser.
 */
export type SafePaymentMethod = PaymentMethod & {
  mercadoPagoAccount: MercadoPagoAccountSummary | null;
  /** Solo relevante para type === "DIGITAL". */
  mercadoPagoLinkState: MercadoPagoLinkState | null;
};
