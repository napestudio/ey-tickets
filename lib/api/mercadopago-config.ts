import { hasEncryptionKey } from "@/lib/crypto/secret-box";

/**
 * Configuración de la vinculación OAuth con la aplicación de MercadoPago de
 * EYTickets. Es el ÚNICO punto que decide si el sistema usa:
 *  - OAuth ("Vincular con MercadoPago"): cuando están todas las env vars.
 *  - Fallback manual (Access Token pegado a mano, legacy): cuando falta alguna.
 *
 * Con OAuth activo, los tokens manuales (`PaymentMethod.apiKey`) dejan de usarse
 * en el checkout: la productora tiene que vincular su cuenta.
 */

export type MercadoPagoOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  testMode: boolean;
};

export function getSiteUrl(): string | null {
  const siteUrl = process.env.MP_SITE_URL?.replace(/\/$/, "");
  if (!siteUrl || !siteUrl.startsWith("http")) return null;
  return siteUrl;
}

export function getMercadoPagoOAuthConfig(): MercadoPagoOAuthConfig | null {
  const clientId = process.env.MP_OAUTH_CLIENT_ID;
  const clientSecret = process.env.MP_OAUTH_CLIENT_SECRET;
  const siteUrl = getSiteUrl();

  if (!clientId || !clientSecret || !siteUrl || !hasEncryptionKey()) {
    return null;
  }

  return {
    clientId,
    clientSecret,
    redirectUri: `${siteUrl}/api/mercadopago/oauth/callback`,
    testMode: process.env.MP_OAUTH_TEST_MODE === "true",
  };
}

export function isMercadoPagoOAuthEnabled(): boolean {
  return getMercadoPagoOAuthConfig() !== null;
}
