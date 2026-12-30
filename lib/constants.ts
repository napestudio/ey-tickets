export const SITE_NAME = "EyTickets";
export const SITE_PROD_URL = "https://eytickets.ar";
export const SITE_URL =
  process.env.NODE_ENV === "production"
    ? SITE_PROD_URL
    : "http://localhost:3000/";

export const SITE_DESCRIPTION = "Plataforma de venta de entradas online";

export const WELCOME_TICKET_PACKAGE_QUANTITY = 30;

/**
 * Payment window of a pending order. Shared by the MercadoPago preference
 * expiration (server) and the OrderTimeOut countdown (client), so it lives in
 * this client-safe module.
 */
export const ORDER_PAYMENT_WINDOW_MS = 15 * 60 * 1000;
