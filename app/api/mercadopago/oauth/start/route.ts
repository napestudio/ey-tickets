import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/get-session";
import { isOrgAdmin, isOrgManager } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import {
  getSiteUrl,
  isMercadoPagoOAuthEnabled,
} from "@/lib/api/mercadopago-config";
import { buildAuthorizationUrl } from "@/lib/api/mercadopago-oauth";
import {
  FLOW_ID_PATTERN,
  LINK_RESULT_PATH,
  OAUTH_COOKIE_NAME,
  OAUTH_COOKIE_PATH,
  OAUTH_FLOW_TTL_MS,
  sealFlowState,
  type LinkErrorReason,
} from "@/lib/api/mercadopago-oauth-flow";

/**
 * Inicia la vinculación con MercadoPago. Se abre en un popup desde el
 * dashboard (ver components/dashboard/connect-mercadopago-button.tsx) para no
 * perder el estado en memoria del wizard de creación de eventos.
 *
 * Query: `name?`, `commission?` (alta), `reconnect?` (id del método a reconectar).
 */
export async function GET(req: NextRequest) {
  const base = getSiteUrl() ?? req.nextUrl.origin;
  const fail = (reason: LinkErrorReason) => {
    const target = new URL(LINK_RESULT_PATH, base);
    target.searchParams.set("result", "error");
    target.searchParams.set("reason", reason);
    const flow = req.nextUrl.searchParams.get("flow");
    if (flow && FLOW_ID_PATTERN.test(flow)) target.searchParams.set("flow", flow);
    return NextResponse.redirect(target);
  };

  if (!isMercadoPagoOAuthEnabled()) return fail("not_configured");

  const session = await getSession();
  const user = session?.user;
  if (!user?.id || !user.producerId) return fail("unauthorized");
  if (!user.isSuperAdmin && !isOrgManager(user.role)) return fail("forbidden");

  const params = req.nextUrl.searchParams;
  const name = (params.get("name") ?? "").trim().slice(0, 100) || null;
  const commissionRaw = params.get("commission");
  const commission = commissionRaw === null || commissionRaw === "" ? NaN : Number(commissionRaw);
  const commissionPercentage =
    Number.isFinite(commission) && commission >= 0 && commission <= 100
      ? commission
      : null;

  const flowParam = params.get("flow");
  const flowId = flowParam && FLOW_ID_PATTERN.test(flowParam) ? flowParam : null;

  const reconnect = params.get("reconnect");
  if (reconnect) {
    const method = await prisma.paymentMethod.findFirst({
      where: { id: reconnect, producerId: user.producerId, type: "DIGITAL" },
      select: { creatorId: true },
    });
    const canManageAll = user.isSuperAdmin || isOrgAdmin(user.role);
    if (!method || (!canManageAll && method.creatorId !== user.id)) {
      return fail("not_found");
    }
  }

  const state = randomBytes(32).toString("base64url");
  const response = NextResponse.redirect(buildAuthorizationUrl(state));
  response.cookies.set(
    OAUTH_COOKIE_NAME,
    sealFlowState({
      state,
      userId: user.id,
      producerId: user.producerId,
      name,
      commissionPercentage,
      reconnect,
      flowId,
      exp: Date.now() + OAUTH_FLOW_TTL_MS,
    }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // tiene que viajar en la redirección top-level desde MP
      path: OAUTH_COOKIE_PATH,
      maxAge: OAUTH_FLOW_TTL_MS / 1000,
    },
  );
  return response;
}
