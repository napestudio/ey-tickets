import {
  getMercadoPagoOAuthConfig,
  type MercadoPagoOAuthConfig,
} from "./mercadopago-config";

/**
 * Cliente mínimo de los endpoints OAuth de MercadoPago.
 *
 * Se usa `fetch` en vez de la clase `OAuth` del SDK porque sus tipos no
 * aceptan `test_token` (necesario para usuarios de prueba) y en este repo no
 * se tipa con `any`.
 *
 * Docs: https://www.mercadopago.com.ar/developers/es/docs/security/oauth
 */

const AUTH_URL = "https://auth.mercadopago.com/authorization";
const API_URL = "https://api.mercadopago.com";

export type MercadoPagoTokens = {
  accessToken: string;
  refreshToken: string;
  publicKey: string | null;
  mpUserId: string;
  liveMode: boolean;
  expiresAt: Date;
};

export type MercadoPagoUserInfo = {
  nickname: string | null;
  email: string | null;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  public_key?: string;
  user_id?: number | string;
  live_mode?: boolean;
  expires_in?: number;
};

type ErrorResponse = {
  error?: string;
  message?: string;
};

/** Error de MP que indica que hay que volver a vincular la cuenta. */
export class MercadoPagoAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MercadoPagoAuthError";
  }
}

function requireConfig(): MercadoPagoOAuthConfig {
  const config = getMercadoPagoOAuthConfig();
  if (!config) {
    throw new Error("La vinculación con MercadoPago no está configurada");
  }
  return config;
}

export function buildAuthorizationUrl(state: string): string {
  const config = requireConfig();
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: config.redirectUri,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

async function requestToken(
  body: Record<string, string | boolean>,
): Promise<MercadoPagoTokens> {
  const config = requireConfig();
  const res = await fetch(`${API_URL}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      ...(config.testMode ? { test_token: true } : {}),
      ...body,
    }),
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as TokenResponse &
    ErrorResponse;

  if (!res.ok) {
    const detail = json.error ?? json.message ?? `HTTP ${res.status}`;
    // invalid_grant / 400-401: code vencido, refresh token usado o app revocada
    if (res.status === 400 || res.status === 401 || json.error === "invalid_grant") {
      throw new MercadoPagoAuthError(detail);
    }
    throw new Error(`MercadoPago OAuth: ${detail}`);
  }

  if (!json.access_token || !json.refresh_token || json.user_id === undefined) {
    throw new Error("MercadoPago OAuth: respuesta incompleta");
  }

  const expiresInSeconds = json.expires_in ?? 15552000; // 180 días por defecto
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    publicKey: json.public_key ?? null,
    mpUserId: String(json.user_id),
    liveMode: json.live_mode ?? true,
    expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
  };
}

export function exchangeCodeForTokens(code: string): Promise<MercadoPagoTokens> {
  const config = requireConfig();
  return requestToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });
}

export function refreshTokens(refreshToken: string): Promise<MercadoPagoTokens> {
  return requestToken({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
}

/** Datos de display de la cuenta vinculada (no críticos: si falla, se sigue). */
export async function getMercadoPagoUser(
  accessToken: string,
): Promise<MercadoPagoUserInfo> {
  try {
    const res = await fetch(`${API_URL}/users/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) return { nickname: null, email: null };
    const json = (await res.json()) as { nickname?: string; email?: string };
    return { nickname: json.nickname ?? null, email: json.email ?? null };
  } catch {
    return { nickname: null, email: null };
  }
}
