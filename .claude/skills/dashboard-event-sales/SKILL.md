---
name: dashboard-event-sales
description: Map of the producer-dashboard sales screens for an event — sold tickets list (ventas), canceled (canceladas), pending bank transfers (transferencias), box-office sale (vender-entrada), quick door sale (venta-rapida) and point-of-sale sellers (punto-de-venta) — plus the core order→ticket issuance rules (markOrderAsPaid/issueTickets, one QR per unit per date, 2x1, seats, SOLDOUT), order/ticket status enums and cancellation semantics. Use when touching orders, ticket issuance, cancellations, transfers confirmation, cash/quick sales, or the sold-tickets table/pagination.
---

# Ventas de un evento (lado asistente: `Order` → `TicketOrder`)

Acá "entrada" = `TicketOrder` (1 QR) y "venta/orden" = `Order`. Ver `ticket-domain-glossary`.

## Rutas

| Ruta | Componentes | Datos / actions |
|---|---|---|
| `evento/[id]/ventas` | `components/dashboard/event-details/sold-tickets-tab.tsx` (síncrono, recibe `firstPage` por props) → `components/dashboard/sold-tickets-table.tsx` (cliente) | La página carga en paralelo `getEventHeader` y la primera página con `getSoldTicketsPaginated(id, SOLD_TICKETS_FIRST_PAGE)`. Paginación, búsqueda y filtros desde el cliente con `getSoldTicketsPaginatedAction` (exige acceso al evento). PDF con `lib/pdf-utils` (lazy). Cancelar: `cancel-ticket-dialog.tsx` → `cancelTicketOrderAction` |
| `evento/[id]/canceladas` | `SoldTicketsTable` | `getEventHeader` + `getSoldTicketsPaginated(id, { onlyCanceled })` en paralelo. En eventos PRIVATE el "volver" va a invitados |
| `evento/[id]/transferencias` | `event-details/transfer-orders-tab.tsx` (recibe `orders` por props) → `transfer-orders-table.tsx` | `getEventHeader` + `getPendingTransferOrdersAction` en paralelo. Confirmar, cancelar y listar transferencias exige `events:edit` (OWNER/ADMIN/MANAGER, no SELLER: confirmar emite entradas) y la ruta tiene la misma regla en `proxy.ts`; se permite con la productora suspendida (`allowBlockedProducer`) porque cierra compras ya hechas. El botón en Ventas solo se muestra a quien puede |
| `evento/[id]/vender-entrada` (`events:sell`) | `components/dashboard/buy-ticket-form.tsx` | En paralelo: `getEventForSale` (tipos con precio como number, descuentos, cargo de servicio; **sin** las entradas emitidas), `getSoldTicketsByType` y `getCashPaymentMethodIdByEvent`. Action: `createCashOrder` (`requireEventSeller`) |
| `evento/[id]/venta-rapida` | `components/dashboard/quick-sale-form.tsx` | Igual que vender-entrada (`getEventForSale` en paralelo). Action: `createQuickSaleOrder` (`requireEventSeller`; adentro todavía usa `getEventById`, porque depende de `price` como number) |
| `dashboard/punto-de-venta` (huérfana) | `add-punto-de-venta-dialog.tsx`, `pos-loader.tsx`, `payment-methods-table.tsx` | Métodos CASH atados a un usuario SELLER (`createPuntoDeVenta`). Los CASH no aparecen en `/configuracion/metodos-de-pago` |

Patrón: encabezado con `getEventHeader` y datos de la tabla en el mismo `Promise.all`, y los tabs reciben todo por props. Ver `dashboard-data-loading`.

## Emisión de entradas (regla central)

- **Pago online o transferencia:** `markOrderAsPaid(orderId, mpData?)` en `lib/api/order-payment.ts`.
  1. `order.updateMany` condicional `PENDING|AWAITING_TRANSFER → PAID`. Es idempotente ante reintentos del webhook o doble click.
  2. Emite **1 `TicketOrder` por unidad y por fecha** de `ticketType.dates`. Si `buyGet === 2` (2x1), duplica la cantidad.
  3. `issueTickets()` crea las entradas, manda el mail con los QR y marca el tipo como `SOLDOUT` si lo vendido alcanzó `quantity`.
  4. Si la orden tiene `seatId`, llama a `Seats.sellSeat`.
- **Regla:** `markOrderAsPaid`/`issueTickets` **no se exportan desde `lib/actions.ts`**. Todo export de un archivo `"use server"` es público, y estas funciones emiten entradas sin cobrar. Ver CLAUDE.md, sección MercadoPago.
- **Venta presencial** (`createCashOrder`): crea la orden PAID con los datos del comprador y emite con `issueTickets`.
- **Venta rápida** (`createQuickSaleOrder`): orden PAID con un comprador ficticio ("Venta Puerta", DNI `12345678`, el email de la productora). Las entradas nacen `VALIDATED` y el PDF se genera en el cliente.
- **Checkout público** (fuera del dashboard): `createSecureOrder` calcula el monto en el servidor (descuentos incluidos), y `createMercadoPagoOrder` usa `Order.totalPrice`, **nunca** un monto que mande el cliente.

## Enums

- **`OrderStatus`:** `ACTIVE | PAID | PENDING | EXPIRED | AWAITING_TRANSFER`. Cancelar una transferencia la pasa a `EXPIRED`.
- **`TicketOrderStatus`:** `VALIDATED | NOT_VALIDATED | CANCELED`.
- **`PaymentType`:** `CASH | DIGITAL` (MercadoPago) `| TRANSFER`.
- **`Order.isInvitation` / `TicketOrder.isInvitation`:** invitaciones (precio 0). Las métricas de venta las excluyen; la asistencia las incluye.

## Cancelación

`cancelTicketOrderAction` (exige `events:edit` y que la entrada sea de la productora) → `cancelTicketOrder` (`lib/api/ticket-orders.ts`), todo en una transacción:
- Pasa la entrada a `CANCELED` y crea un `CanceledTicketOrder` (motivo, detalle, reembolsada, quién).
- **Libera el asiento**, si tenía (vuelve a `AVAILABLE`).
- **Libera stock:** `Order.quantity` pasa a ser las unidades que todavía tienen entradas activas, `ceil(activas / ticketsPerUnit)`, donde `ticketsPerUnit` = fechas × 2 si es 2x1. Así el tipo de entrada recupera el lugar, porque el vendido se calcula sumando `Order.quantity` PAID. Si el tipo estaba `SOLDOUT` y ahora tiene lugar, vuelve a `ACTIVE`.
- `Order.totalPrice` **no** cambia: la plata cobrada sigue en los reportes y el reembolso se registra en `CanceledTicketOrder.refunded`. En los reportes, "tickets vendidos" sí baja.

## Performance / gotchas

- Las queries de ventas filtran `orders` por `eventId`/`ticketTypeId` + `status`, y `ticket_orders` por `eventId`/`orderId`. Esas columnas necesitan índice (ver `dashboard-data-loading`).
- `getSoldTicketsPaginated` trae el evento (`getEventHeader`, cacheado por request) y los tipos de entrada del evento **una vez por página** y arma la misma forma de salida que antes (`order.event`, `order.ticketType`, `ticketType`). Si agregás un campo de evento o de tipo de entrada a la tabla, sumalo a esos dos selects, no como `include` por fila. Lo que queda mejorable: OFFSET y la búsqueda `ILIKE '%…%'` en 5 columnas (pg_trgm, batch 2).
- La tabla reemplaza todo el body por "Cargando..." al paginar.
- **Sobreventa:** todo camino que crea una orden reserva unidades con `reserveTicketUnits` (lock de fila) dentro de su transacción; las pantallas muestran `quantity − comprometidas` (`getCommittedUnitsByEvent`). Detalle, decisiones de producto y la regla para caminos nuevos: skill `ticket-stock-flow`, sección "Stock del lado asistente".
- **Boletería** (`createCashOrder`): del formulario solo se usan tipo, cantidad, código y comprador (`CashOrderInput`); el precio se calcula en el servidor con `priceOrder` (`lib/order-pricing.ts`, el mismo del checkout) y el método de efectivo se resuelve del evento.
- **Mail de las entradas**: si falla, se loguea y la venta sigue (las entradas ya existen). Antes el error hacía que la boletería mostrara "error" y se vendiera dos veces.
