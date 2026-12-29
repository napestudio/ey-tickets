import { timingSafeEqual } from "node:crypto";
import { refreshExpiringAccounts } from "@/lib/api/mercadopago-accounts";

/**
 * Cron diario (vercel.json): renueva por adelantado los tokens OAuth de
 * MercadoPago que vencen en los próximos 30 días (MP los vence a los 180).
 * Vercel manda `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;

  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const result = await refreshExpiringAccounts();
  return Response.json(result);
}
