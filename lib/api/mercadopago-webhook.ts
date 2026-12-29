import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Validación del header `x-signature` de las notificaciones de MercadoPago.
 * https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks
 *
 * Formato: `x-signature: ts=<ts>,v1=<hmac>`; el HMAC-SHA256 (hex) se calcula
 * con MP_WEBHOOK_SECRET sobre el manifest `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
 *
 * Es defensa en profundidad: el webhook igual vuelve a consultar el pago a la
 * API de MP con el token de la productora antes de marcar nada como pagado.
 */

export type SignatureCheck = "valid" | "invalid" | "not_configured" | "missing";

export function verifyMercadoPagoSignature(
  req: Request,
  dataIdFromBody: string | null,
): SignatureCheck {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return "not_configured";

  const header = req.headers.get("x-signature");
  if (!header) return "missing";

  let ts: string | null = null;
  let v1: string | null = null;
  for (const part of header.split(",")) {
    const [key, value] = part.split("=").map((s) => s.trim());
    if (key === "ts") ts = value ?? null;
    if (key === "v1") v1 = value ?? null;
  }
  if (!ts || !v1) return "invalid";

  const url = new URL(req.url);
  const rawDataId = url.searchParams.get("data.id") ?? dataIdFromBody;
  // MP pide el data.id en minúsculas cuando es alfanumérico
  const dataId = rawDataId ? rawDataId.toLowerCase() : null;
  const requestId = req.headers.get("x-request-id");

  let manifest = "";
  if (dataId) manifest += `id:${dataId};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;

  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(v1, "utf8");
  return a.length === b.length && timingSafeEqual(a, b) ? "valid" : "invalid";
}
