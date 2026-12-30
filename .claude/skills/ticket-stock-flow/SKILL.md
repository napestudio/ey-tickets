---
name: ticket-stock-flow
description: Explains the producer ticket-stock pool model (StockPackage → TicketType.quantity → MemberStockAllocation → available), every mutation entry point that affects it, and the rule new mutations must follow to stay consistent and keep the dashboard widget fresh. Also the attendee side: committed units (paid, awaiting transfer, 15-min checkout reservation), reserveTicketUnits row lock against overselling, late payments and what sale screens show as left. Use when touching ticket-type quantity, stock adjustments, member allocations, seat generation, ticket packages, the "Disponibles" sidebar widget, or any path that creates/pays an Order (checkout, box office, quick sale, invitations, transfers, MercadoPago webhook).
---

# Flujo de stock de tickets (pool de la productora)

## Modelo

```
StockPackage (paymentStatus=PAID, status=ACTIVE)  →  totalPool
TicketType.quantity (status != DELETED)             →  usedByTicketTypes
MemberStockAllocation.quantity                      →  allocatedToMembers

available = totalPool - usedByTicketTypes - allocatedToMembers
```

Calculado en `lib/api/ticket-stock.ts`, siempre `producerId`-scoped (nunca global):

- `getProducerStockSummary()` — resumen completo (pool, usado, cupos, `available`, `soldTickets`). Lo usan la página `/dashboard/ticket-stock`, el panel superadmin y las validaciones de mutación.
- `getProducerAvailableStock()` — solo `available` (mismos 3 agregados del pool vía `getProducerPoolTotals`, sin el agregado de órdenes vendidas). Es lo que muestra el widget "Disponibles": el layout del dashboard lo calcula en el servidor y lo pasa como `fallbackData`, y el hook `useProducerStockSummary()` (`hooks/use-producer-stock-summary.ts`) lo revalida vía el server action `getProducerStockAvailableAction()` (`lib/actions.ts`) — ver skill `client-state-management` para por qué es un hook SWR y no un store de Zustand.

`soldTickets` (suma de `Order.status = PAID`) **no** resta de `available` — vender un ticket no libera pool, solo consume el `TicketType.quantity` ya reservado. Por eso el widget no lo necesita.

## Puntos de mutación (todo lo que cambia `available`)

| Qué cambia | Función | Archivo | Vía |
|---|---|---|---|
| `StockPackage` → PAID (aumenta pool) | `confirmStockPackagePurchase` | `lib/api/ticket-stock.ts` | Webhook MercadoPago (`app/api/mercadopago/stock/route.ts`) — **fuera de la sesión del productor** |
| `StockPackage` create/cancel/adjust | `createStockPackage`, `cancelStockPackage`, `adjustProducerStock` | `lib/api/superadmin/stock-packages.ts` | Rutas REST de superadmin (`app/api/superadmin/productoras/[id]/{tickets,stock}/route.ts`), auth por token — **fuera de la sesión del productor** |

> `cancelStockPackage` valida contra `committed` (`usedByTicketTypes + allocatedToMembers`) igual que `adjustProducerStock` antes de cancelar un paquete ACTIVE/PAID — si el pool resultante quedaría por debajo de lo comprometido, tira un error 422. Antes no validaba nada y era posible dejar `available` negativo cancelando un paquete cuya cantidad ya estaba consumida por tipos de entrada o cupos de miembro.
| `TicketType.create` | `createTicketTypeWithLimit` | `lib/api/ticket-types.ts` | `createTicketType` (`lib/actions.ts`, `'use server'`) |
| `TicketType.quantity`/status update | `updateTicketTypeWithLimit` | `lib/api/ticket-types.ts` | `updateTicketType` (`lib/actions.ts`, `'use server'`) |
| Ajuste de stock (delta-based) | `adjustTicketTypeStock` | `lib/api/ticket-types.ts` | `adjustTicketStock` (`lib/actions.ts`, `'use server'`) |
| Generación/regeneración de asientos | `generateSeatsForEventVenue` | `lib/api/seats.ts` | `generateSeatsAction`/`regenerateSeatsAction` (`lib/actions.ts`) |
| `MemberStockAllocation` upsert/delete | `upsertMemberStockAllocation`, `removeMemberStockAllocation` | `lib/api/ticket-stock.ts` | `assignMemberAllocationAction`, `removeMemberAllocationAction` (`lib/actions.ts`) |

## Regla para mutaciones nuevas

1. **Nunca escribir `TicketType.quantity` directo con `prisma.ticketType.update`.** Si es un ajuste de cantidad de un `TicketType` ya existente, pasar por `adjustTicketTypeStock(ticketTypeId, delta, performedById, producerId, reason)` — valida contra las unidades comprometidas (piso: vendidas, invitadas, transferencias y checkouts abiertos) y contra el pool disponible (techo), toma el lock de fila del tipo, y registra el `TicketStockMovement`. `generateSeatsForEventVenue` es el ejemplo de referencia: calcula `delta = count - current.quantity` y llama a `adjustTicketTypeStock` en vez de sobreescribir `quantity`.
2. **El componente cliente que dispara la mutación debe llamar `refreshProducerStockSummary()`** (de `hooks/use-producer-stock-summary.ts`) después de que la mutación resuelva con éxito, para que el widget "Disponibles" del sidebar se actualice al instante. No es estrictamente necesario para la corrección (el hook igual se revalida solo cada 120s y al volver el foco a la pestaña, como mucho una vez por minuto), pero sin la llamada explícita el usuario ve un número desactualizado hasta ese momento.
3. **Los dos puntos fuera de sesión** (webhook de MercadoPago, panel superadmin) no tienen ningún componente cliente al que llamarle `refreshProducerStockSummary()` — dependen exclusivamente del polling/revalidate-on-focus del hook para que un dashboard ya abierto se entere del cambio. Si se agrega una ruta nueva en esa categoría (fuera de `lib/actions.ts`, sin sesión de productor), no hace falta (ni es posible) conectarla al refresh del cliente — alcanza con que su escritura pase por las funciones correctas de `lib/api/ticket-stock.ts`/`lib/api/ticket-types.ts` para que el próximo poll la refleje.
4. **Toda server action que mute el pool debe validar que `session.user.producerId` sea dueño del recurso que está tocando** (nunca confiar en un `producerId` recibido como argumento del cliente, ni asumir que un `eventId`/`ticketId`/`userId` pertenece a la productora de quien llama). `assignMemberAllocationAction`, `removeMemberAllocationAction`, `createTicketType` y `updateTicketType` (`lib/actions.ts`) no tenían este chequeo — se agregó siguiendo el patrón ya usado en `adjustTicketStock` (`getSession()` + comparar contra `session.user.producerId`).

## Stock del lado asistente: sobreventa (implementado 2026-12-30)

`TicketType.quantity` es lo que se puede vender **en unidades** (1 unidad = 1 `Order.quantity` = 1 QR por fecha, 2 si es 2x1). Todo vive en `lib/api/ticket-availability.ts`.

- **Unidades comprometidas** (`committedOrdersWhere()`): orden `PAID` (ventas, boletería, invitaciones), `AWAITING_TRANSFER` (reserva hasta que la productora confirma o cancela), o `PENDING` dentro de la ventana de pago (`ORDER_PAYMENT_WINDOW_MS`, 15 min). Un checkout abandonado se libera solo al vencer la ventana, **sin cron**, porque deja de matchear el filtro.
- **`reserveTicketUnits(tx, ticketTypeId, units)`**: toma `SELECT … FOR UPDATE` sobre la fila del tipo y verifica que entren las unidades; si no, tira `UserError` ("Se agotaron…" / "Solo quedan N…"). **Todo camino que comprometa unidades lo llama dentro de la transacción que crea la orden**, con `RESERVATION_TX_OPTIONS`: `createSecureOrder` (checkout), `createCashOrder` (boletería), `createQuickSaleOrder` y `inviteUserToEvent` (y el bulk, que lo usa por fila). Un camino nuevo que se lo saltee vuelve a abrir la sobreventa.
- **Conversiones de una orden PENDING** (`saveBuyerData` para gratis/MercadoPago, `markOrderAwaitingTransfer` para transferencia): exigen `createdAt` dentro de la ventana; fuera de ella la orden perdió la reserva ("La orden venció").
- **Pago aprobado tarde** (decisión de producto): se emite igual, nunca se cobra sin entregar. `markOrderAsPaid` acepta también una orden `EXPIRED` cuando viene un pago de MercadoPago verificado, y si el tipo queda por encima de su cupo loguea `[stock] Sobreventa por pago tardío…`.
- **`adjustTicketTypeStock`** toma el mismo lock de fila; su piso es lo comprometido (no solo lo pagado), y si suma stock a un tipo `SOLDOUT` lo reabre (`ACTIVE`).
- **`SOLDOUT`** lo pone `markSoldOutIfFull` cuando las unidades **pagas** llegan al cupo (las reservas no cambian el estado, pueden vencer). Cancelar una entrada lo reabre.
- **UI**: las pantallas de venta cargan `getCommittedUnitsByEvent(eventId)` y muestran `quantity − count` con `lib/ticket-units.ts` (`remainingUnits`, `maxUnitsPerSale`). **No dividir por `buyGet`**: la cuenta ya está en unidades (la boletería y la venta rápida mostraban el doble de disponibles en un 2x1, y el diálogo de invitaciones restaba QRs).
- **Mesas** (mapa de asientos): `generateSeatsForEventVenue` sincroniza `quantity` como suma de capacidades (fila = 1, mesa = `tableCapacity`), que es lo que lleva la orden de una mesa.
- **Lock**: ventas solo toman el lock de fila del tipo; si se implementa el lock por productora de la sección siguiente, tomarlo **antes** que el de fila para no generar deadlocks.
- **Prueba de concurrencia** (2026-12-30, Postgres local): 12 compras simultáneas con stock 5 → sin lock entraban 10–12, con lock exactamente 5.

## Concurrencia del pool de la productora (pendiente — diseño acordado, no implementado)

Todos los puntos de mutación de la tabla anterior (salvo `confirmStockPackagePurchase`, que solo incrementa el pool) hacen "leer `available`/piso → validar → escribir" **sin ninguna serialización contra otros escritores del mismo `producerId`**. Dos requests concurrentes (dos pestañas, dos usuarios de la misma productora) pueden leer el mismo remanente, pasar ambos la validación, y terminar comprometiendo más de lo que el pool permite. `adjustTicketTypeStock` ya usa `prisma.$transaction`, pero bajo Read Committed (el nivel de aislamiento default de Postgres) eso tampoco alcanza sin un lock explícito — dos transacciones concurrentes igual pueden leer el mismo remanente antes de que la otra escriba.

**Diseño acordado para cuando se implemente:** un advisory lock de Postgres por `producerId`, tomado al inicio de cada mutación:

1. Nuevo helper en `lib/api/ticket-stock.ts`:
   ```ts
   export async function withProducerStockLock<T>(
     producerId: string,
     fn: (tx: Prisma.TransactionClient) => Promise<T>
   ): Promise<T> {
     return prisma.$transaction(async (tx) => {
       await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${producerId})::bigint)`;
       return fn(tx);
     });
   }
   ```
   `pg_advisory_xact_lock` se libera solo al terminar la transacción (commit o rollback), sin unlock manual. Una colisión de hash entre dos `producerId` distintos solo genera contención extra ocasional, nunca un resultado incorrecto.
2. `getProducerStockSummary` pasa a aceptar un cliente/transacción opcional (default al `prisma` global, retrocompatible con sus ~8 call sites actuales) para poder leerse dentro de la misma transacción que toma el lock.
3. Envolver con `withProducerStockLock` (usando el `tx` recibido para todas las lecturas/escrituras internas, incluida la llamada a `getProducerStockSummary`): `createTicketTypeWithLimit`, `updateTicketTypeWithLimit`, `upsertMemberStockAllocation`, `cancelStockPackage`, `adjustProducerStock`; y hacer que `adjustTicketTypeStock` use este mismo helper en vez de su `prisma.$transaction` propio.
4. De paso, `updateTicketTypeWithLimit` deja de duplicar el cálculo de pool inline y reusa `getProducerStockSummary` + `summary.available + current.quantity` (mismo patrón que `upsertMemberStockAllocation`).

No existe (todavía) ningún patrón de locking manual en el repo (`$queryRaw` se usa hoy solo para reportes read-only en `lib/api/reportes.ts`) — sería el primer caso. Antes de implementarlo, probar bajo concurrencia real (dos llamadas simultáneas a una función lockeada pidiendo cada una más de la mitad del `available`, confirmar que solo una tiene éxito).
