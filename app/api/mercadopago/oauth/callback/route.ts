import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/get-session";
import { getSiteUrl } from "@/lib/api/mercadopago-config";
import {
  exchangeCodeForTokens,
  getMercadoPagoUser,
} from "@/lib/api/mercadopago-oauth";
import { upsertLinkedAccount } from "@/lib/api/mercadopago-accounts";
import {
  LINK_RESULT_PATH,
  OAUTH_COOKIE_NAME,
  OAUTH_COOKIE_PATH,
  openFlowState,
  type LinkErrorReason,
} from "@/lib/api/mercadopago-oauth-flow";

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Redirect URI registrado en la aplicación de MercadoPago. Recibe el `code`,
 * lo canjea por tokens y guarda la cuenta vinculada. Siempre termina en la
 * página de resultado, que avisa al dashboard y cierra el popup.
 */
export async function GET(req: NextRequest) {
  const base = getSiteUrl() ?? req.nextUrl.origin;

  const respond = (params: Record<string, string>) => {
    const target = new URL(LINK_RESULT_PATH, base);
    for (const [key, value] of Object.entries(params)) {
      target.searchParams.set(key, value);
    }
    const response = NextResponse.redirect(target);
    // El flujo es de un solo uso
    response.cookies.set(OAUTH_COOKIE_NAME, "", {
      path: OAUTH_COOKIE_PATH,
      maxAge: 0,
    });
    return response;
  };
  const fail = (reason: LinkErrorReason) =>
    respond({ result: "error", reason });

  const sealed = req.cookies.get(OAUTH_COOKIE_NAME)?.value;
  const flow = sealed ? openFlowState(sealed) : null;
  if (!flow) return fail("expired");
  const withFlow = (params: Record<string, string>) =>
    respond(flow.flowId ? { ...params, flow: flow.flowId } : params);
  const failFlow = (reason: LinkErrorReason) =>
    withFlow({ result: "error", reason });

  const params = req.nextUrl.searchParams;
  if (params.get("error")) return failFlow("denied");

  const state = params.get("state");
  const code = params.get("code");
  if (!state || !code || !safeEqual(state, flow.state)) {
    return failFlow("invalid_state");
  }

  // En computadoras compartidas: si cambió el usuario logueado en el medio, abortar
  const session = await getSession();
  if (
    !session?.user?.id ||
    session.user.id !== flow.userId ||
    session.user.producerId !== flow.producerId
  ) {
    return failFlow("session_changed");
  }

  let tokens;
  try {
    tokens = await exchangeCodeForTokens(code);
  } catch (error) {
    console.error("[MP OAuth] Error canjeando el código", error);
    return failFlow("exchange_failed");
  }

  const mpUser = await getMercadoPagoUser(tokens.accessToken);
  const result = await upsertLinkedAccount({
    userId: flow.userId,
    producerId: flow.producerId,
    tokens,
    user: mpUser,
    name: flow.name,
    commissionPercentage: flow.commissionPercentage,
    reconnectPaymentMethodId: flow.reconnect,
  });

  if (!result.ok) return failFlow(result.reason);

  revalidatePath("/dashboard/configuracion/metodos-de-pago");
  return withFlow({ result: "success", pm: result.paymentMethodId });
}
