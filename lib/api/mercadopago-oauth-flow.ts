import { z } from "zod";
import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";

/**
 * Estado del flujo OAuth de vinculación, guardado cifrado en una cookie
 * httpOnly entre /api/mercadopago/oauth/start y /callback.
 */

export const OAUTH_COOKIE_NAME = "mp_oauth";
export const OAUTH_COOKIE_PATH = "/api/mercadopago/oauth";
export const OAUTH_FLOW_TTL_MS = 10 * 60 * 1000;

/** Página (fuera del layout del dashboard) que muestra el resultado en el popup. */
export const LINK_RESULT_PATH = "/vincular-mercadopago";

const flowStateSchema = z.object({
  state: z.string().min(32),
  userId: z.string(),
  producerId: z.string(),
  name: z.string().nullable(),
  commissionPercentage: z.number().nullable(),
  reconnect: z.string().nullable(),
  /** Id del popup que inició el flujo: el dashboard solo acepta su propio resultado. */
  flowId: z.string().nullable(),
  exp: z.number(),
});

export const FLOW_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export type OAuthFlowState = z.infer<typeof flowStateSchema>;

export function sealFlowState(state: OAuthFlowState): string {
  return encryptSecret(JSON.stringify(state));
}

export function openFlowState(sealed: string): OAuthFlowState | null {
  try {
    const parsed: unknown = JSON.parse(decryptSecret(sealed));
    const result = flowStateSchema.safeParse(parsed);
    if (!result.success || result.data.exp < Date.now()) return null;
    return result.data;
  } catch {
    return null;
  }
}

/** Códigos de error que entiende la página de resultado. */
export type LinkErrorReason =
  | "not_configured"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "expired"
  | "denied"
  | "invalid_state"
  | "session_changed"
  | "exchange_failed"
  | "different_account"
  | "already_linked";
