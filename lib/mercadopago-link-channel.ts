/**
 * Canal entre el popup de vinculación con MercadoPago y el dashboard que lo
 * abrió. Se usa BroadcastChannel (mismo origen) en vez de window.opener porque
 * la página de MP puede cortar el opener (COOP) y en mobile el popup se abre
 * como pestaña. El mensaje no lleva datos sensibles: el dashboard vuelve a
 * pedir el método al servidor con la sesión del usuario.
 */

export const MP_LINK_CHANNEL = "mp-oauth";

export type MercadoPagoLinkMessage = { flowId: string | null } & (
  | { result: "success"; paymentMethodId: string }
  | { result: "error"; reason: string }
);

/** Nombre de la ventana popup (también la identifica al volver de MP). */
export const MP_LINK_WINDOW_NAME = "mp-oauth";

export const MP_LINK_ERROR_MESSAGES: Record<string, string> = {
  not_configured: "La vinculación con MercadoPago todavía no está disponible.",
  unauthorized: "Tenés que iniciar sesión para vincular una cuenta.",
  forbidden: "Tu usuario no tiene permisos para vincular cuentas de MercadoPago.",
  not_found: "No encontramos el método de pago a reconectar.",
  expired: "La vinculación expiró. Volvé a intentarlo desde el dashboard.",
  denied: "Cancelaste la autorización en MercadoPago.",
  invalid_state:
    "No pudimos verificar la vinculación. Volvé a intentarlo desde el dashboard.",
  session_changed:
    "La sesión cambió durante la vinculación. Volvé a intentarlo desde el dashboard.",
  exchange_failed: "MercadoPago no confirmó la vinculación. Volvé a intentarlo.",
  different_account:
    "Vinculaste una cuenta de MercadoPago distinta a la de este método. Para cobrar con otra cuenta, creá un método de pago nuevo.",
  already_linked:
    "Esa cuenta de MercadoPago ya está vinculada en otro método de pago de tu productora.",
};

export function getLinkErrorMessage(reason: string | null | undefined) {
  return (
    (reason && MP_LINK_ERROR_MESSAGES[reason]) ||
    "No pudimos vincular la cuenta de MercadoPago. Volvé a intentarlo."
  );
}
