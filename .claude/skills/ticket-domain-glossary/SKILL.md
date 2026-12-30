---
name: ticket-domain-glossary
description: Glossary that disambiguates the word "ticket" in this codebase — producer-side stock the producer buys from the platform (StockPackage — formerly TicketPackage —, MemberStockAllocation, the "Disponibles" pool, UI word "tickets") vs attendee-side tickets (Order, TicketOrder = one issued QR, UI word "entradas"), plus TicketType.quantity as the bridge between both. Use before naming anything with "ticket", writing UI copy about tickets/entradas, reading stock or sales code, or whenever a request says "tickets" and it is unclear which side it means.
---

# "Ticket" en este proyecto: stock de la productora vs entradas del asistente

La palabra "ticket" se usa para **dos cosas distintas**. Antes de escribir código, copy o una query, identificá de qué lado estás.

## Glosario

| Concepto | Modelo Prisma | Término en código (nuevo) | UI (español) |
|---|---|---|---|
| Stock que la **productora** le compra a la plataforma (EYTickets) | `StockPackage` (tabla `ticket_packages`, enums `TicketPackageStatus`/`TicketPackagePaymentStatus` en Postgres) | stock package / producer stock pool | "tickets", "Stock de Tickets", "paquete de tickets", "Adquirir tickets", "Precio por ticket" |
| Cupo del pool asignado a un miembro de la productora | `MemberStockAllocation` (tabla `member_ticket_allocations`) | member stock allocation | "cupo", "Cupos por miembro" |
| Disponible del pool | calculado: `getProducerStockSummary()` / `getProducerAvailableStock()` en `lib/api/ticket-stock.ts` | available stock | "Disponibles" (widget del sidebar) |
| Tipo de entrada de un evento y su cantidad | `TicketType` (`quantity` = cuánto reserva del pool **y** cuánto se puede vender) | ticket type / quantity | "tipo de entrada", "Stock", "Cantidad inicial" |
| Ajuste de la cantidad de un tipo de entrada | `TicketStockMovement` | ticket type stock movement | "historial de stock" |
| Compra que hace un **asistente** (N unidades de un tipo) | `Order` (tabla `orders`) | order | "venta", "compra", "orden" |
| Entrada emitida: **1 QR** por unidad y por fecha | `TicketOrder` (tabla `ticket_orders`; relación `Event.tickets`) | ticket / attendee ticket | "entrada", "Entradas vendidas", "Entradas validadas" |

El puente entre los dos lados es `TicketType.quantity`: al crear o ajustar un tipo de entrada se **consume pool** de la productora, y esa misma cantidad es el inventario que pueden comprar los asistentes. Vender una entrada **no** libera ni consume pool extra. Ver la skill `ticket-stock-flow`.

`TicketOrder` es un nombre histórico engañoso: **no es una orden**, es la entrada individual (con QR, estado `NOT_VALIDATED`/`VALIDATED`/`CANCELED`). La orden es `Order`.

## Reglas

1. **Código nuevo:**
   - `ticket` a secas = entrada del asistente (`TicketOrder`).
   - Lo del lado productora lleva siempre `stock`: `stockPackage`, `stockPool`, `availableStock`, `memberStockAllocation`. Nunca un identificador nuevo tipo `producerTickets` o `ticketCredits`.
2. **UI:**
   - Lado productora = **"tickets"**: es lo que los clientes ya conocen, no cambiarlo.
   - Lado asistente = **"entradas"**: un tipo de entrada es "tipo de entrada", nunca "tipo de ticket".
   - Si cambiás un label que aparece en una guía de `/docs`, actualizá la guía (skill `docs-site`).
3. **API externa de superadmin** (`app/api/superadmin/productoras/[id]/tickets…`, keys JSON como `ticketPackages`): es un contrato consumido por un panel externo. **No renombrar URLs ni keys JSON**, aunque internamente se renombren modelos o funciones.
4. **`TicketOrder` no se renombra:** tiene ~140 usos, la app `/validar` y choca con el ícono `Ticket` de `lucide-react`. Se documenta con este glosario.

## Renombre del lado productora (hecho, 2026-12-29)

`TicketPackage → StockPackage`, `MemberTicketAllocation → MemberStockAllocation`, `TicketPackageStatus → StockPackageStatus`, `TicketPackagePaymentStatus → StockPackagePaymentStatus`; relaciones `Producer.stockPackages`, `Producer.memberStockAllocations`, `User.memberStockAllocation`; funciones `getStockPackagesByProducer`, `confirmStockPackagePurchase`, `upsertMemberStockAllocation`, `purchaseStockPackageAction`, etc.; `lib/api/superadmin/tickets.ts` → `lib/api/superadmin/stock-packages.ts`.

- Solo en código: `@@map` conserva las tablas (`ticket_packages`, `member_ticket_allocations`) y los tipos enum de Postgres. Se verificó que el DDL completo generado por ambos schemas es idéntico y que el diff de migración es vacío (ver skill `prisma-migrations`). En **raw SQL** se siguen usando los nombres físicos.
- La respuesta de `GET /api/superadmin/productoras/[id]` sigue devolviendo la key `ticketPackages` (mapeo explícito en `lib/api/superadmin/producers.ts`). Se verificó con un diff de las respuestas antes/después.
- Si ves los nombres viejos en una branch o un PR anterior, es código previo al renombre.
