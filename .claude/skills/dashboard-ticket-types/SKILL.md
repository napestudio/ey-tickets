---
name: dashboard-ticket-types
description: Map of the ticket-type (tipos de entrada) screens in the producer dashboard — list (evento/ticket-types/[eventId]), create (evento/[id]/ticket-types/new), edit + stock control (…/[ticketTypeId]/edit), and the entradas tab cards — with their components, actions, lib/api functions, enums (TicketTypeStatus, TicketTypes), the dates JSON and 2x1 (buyGet) rules. Use when changing how ticket types are created, edited, paused, deleted, priced or displayed. For quantity/stock-pool rules defer to the ticket-stock-flow skill.
---

# Tipos de entrada (`TicketType`)

Un tipo de entrada es lo que compra el asistente ("General", "VIP"…). Su `quantity` se reserva del pool de "tickets" de la productora. Ver `ticket-domain-glossary` y `ticket-stock-flow`.

## Rutas

| Ruta | Página → componente | Datos / actions |
|---|---|---|
| `/dashboard/evento/ticket-types/[eventId]` (listado; es el tile "Tipos de entradas" del hub, ojo que está **fuera** de `evento/[id]`) | `dashboard/components/ticket-types-table/ticket-types-table.tsx` (filtro por estado, links a editar) | `getTicketTypesWithStatsByEventId`. **Sin chequeo de sesión** en la página |
| `/dashboard/evento/[id]/ticket-types/new` | `dashboard/components/ticket-type-form/ticket-type-form.tsx` | Los no-admin necesitan `EventMember` (`getUserEventRole`). `getRemainingTicketsForEvent` da el máximo. `createTicketType` (`lib/actions.ts`) → `createTicketTypeWithLimit` (`lib/api/ticket-types.ts`). Después: `refreshProducerStockSummary()` |
| `/dashboard/evento/[id]/ticket-types/[ticketTypeId]/edit` | `dashboard/components/edit-ticket-type-form/edit-ticket-type-form.tsx` + `stock-movement-log` | `getTicketTypeWithSoldCount`, `getTicketStockMovements`, `getProducerStockSummary` (para `maxAddable`). Actions: `updateTicketType`, `adjustTicketStock` (±10/±20/±100 o un valor propio), borrar = status `DELETED` |
| `/dashboard/evento/[id]/entradas` (huérfana) | `components/dashboard/event-details/tickets-tab.tsx` → `components/dashboard/info-ticket-type-card.tsx` (pausar o borrar con `uptdate-status-ticketType-alert`) | La página carga en paralelo `getEventHeader`, `getTicketTypesByEventId` y `getTicketTypeSalesStats` (1 `groupBy` con lo vendido por tipo), y la card recibe `totalSold` por prop. Antes cada card llamaba al action `getStats` en un `useEffect` (N+1) |

**Muerto:** `dashboard/components/ticket-types-accordion/`, `components/dashboard/ticket-type-card.tsx`.

## Enums y campos

- **`status: TicketTypeStatus`:** `ACTIVE | INACTIVE` ("Pausado") `| ENDED | DELETED | SOLDOUT`.
  - `DELETED` es un borrado lógico: toda query de tipos visibles filtra `status: { not: "DELETED" }`.
  - `SOLDOUT` lo setea `issueTickets()` (`lib/api/order-payment.ts`) cuando lo vendido (`getStats`) alcanza `quantity`.
- **`type: TicketTypes`:** `NORMAL | ABONO | PROMO | DESCUENTO | COMPRA_X_OBTEN_Y`. El formulario siempre manda `NORMAL`.
- **`dates`:** JSON string `[{ id, date }]`. Se emite **una entrada (QR) por unidad y por fecha** (`markOrderAsPaid` / `createCashOrder`).
- **`buyGet === 2`:** 2x1, la cantidad de entradas emitidas se duplica. Tenerlo en cuenta en cualquier cálculo de "vendidas vs capacidad".
- **`limitPerSale`** (columna `limit_per_sale`): máximo por compra.
- **`position`:** orden de display.
- **`price` / `discount`:** son `Decimal`. Hay que serializarlos a number antes de pasarlos a componentes cliente (`serialize()` en `lib/actions.ts`, o el mapeo de `getEventById`).
- **`isFree`:** entrada gratuita.

## Reglas

- **Cantidad:** nunca escribir `quantity` directo. Crear pasa por `createTicketTypeWithLimit`, ajustar por `adjustTicketTypeStock` (delta, con validación de piso y techo y registro en `TicketStockMovement`). Todo el detalle está en la skill `ticket-stock-flow`.
- **Después de cualquier mutación** que cambie `quantity` o el estado (crear, ajustar, pausar, borrar), el componente cliente llama a `refreshProducerStockSummary()`.
- **Revalidación:** `updateTicketType` toma el `eventId` de la DB (no del `data` del cliente) y revalida `/dashboard/evento/${eventId}` con `"layout"` y la lista `/dashboard/evento/ticket-types/${eventId}`. `adjustTicketStock` revalida las mismas dos. No agregar `router.refresh()` después de estas actions: duplica el render (ver `dashboard-data-loading`).
- **Bug conocido:** `cancelTicketOrderAction` cancela la entrada (`TicketOrder`) pero no toca `Order.quantity`, así que la entrada cancelada sigue contando como vendida en los cálculos de stock.
