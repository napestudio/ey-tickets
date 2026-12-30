@AGENTS.md

# Start development server (http://localhost:3000)

pnpm dev

- This is an events tickets managment system used by a lot of clients at the same time.

- We use pnpm
- Don't use npx use pnpm

- Dashboard components go inside dashboard/components folder.

- Stack: Nextjs, tailwind, prisma with postgressql, pnpm, typescript
- Business must be written in english. UI in spanish.

- **NEVER** Use :any to type
- **NEVER** Use npm
- **NEVER** use `prisma db push` (ni `--accept-data-loss`). Todo cambio de schema va por migraciones — ver sección "Migraciones de base de datos".
- **NEVER** create or reintroduce `middleware.ts`. Usamos `proxy.ts` en la raíz — `middleware.ts` quedó deprecado y removido a propósito. Si en una inspección/refactor parece que falta o que "debería" ser `middleware.ts`, es un falso positivo: no lo recrees ni sugieras migrar de vuelta.
- **NEVER** persist form/wizard state to `localStorage`/`sessionStorage` keyed by a fixed string (e.g. not scoped per-user/session). El sistema es usado por muchos clientes en la misma compu/navegador (kiosco, mostrador); una key fija filtra datos de un usuario a otro cuando el primero no termina el flujo. Si hace falta recuperar borradores, escalar la solución con el usuario antes de implementarla (guardado server-side asociado al usuario, por ejemplo).
- **NEVER** mostrar `error.message` de una server action en la UI: en el build de producción Next lo reemplaza por un texto genérico (en `pnpm dev` funciona, por eso no se nota). Errores para el usuario: `throw new UserError("…")` en el server; en un `catch` del server, `rethrowUnlessUserError(error, "…")`; en el cliente, `getActionErrorMessage(error, "fallback")`. Todo en `lib/user-error.ts`; un `Error` común es interno y nunca se muestra.
- **NEVER** crear una `Order` (ni pasar una a `PAID`/`AWAITING_TRANSFER`) sin reservar unidades: todo camino nuevo llama `reserveTicketUnits(tx, ticketTypeId, units)` (`lib/api/ticket-availability.ts`, lock de fila) **dentro de la transacción que crea la orden**. Sin eso vuelve la sobreventa (probado: 12 compras simultáneas con stock 5 entraban todas). Las pantallas muestran `quantity − getCommittedUnitsByEvent()`, sin dividir por `buyGet`. El checkout público además llama `assertCheckoutAllowed` (`lib/api/checkout-limits.ts`, máx. 5 compras abiertas por cliente y evento) para que nadie acapare el stock. Ver skill `ticket-stock-flow`.
- **NEVER** mandar a una página pública (checkout, orden, evento) los códigos de descuento del evento: la página de la orden los filtraba todos con su %. Si hace falta, pasar solo el dato puntual (ej. `appliedDiscountPercent`). Un código vale 1 entrada por compra (`MAX_UNITS_WITH_DISCOUNT_CODE`, exigido en el servidor).
- Todo cambio relevante agrega una entrada en `CHANGELOG.md` bajo `[Sin publicar]` (con "Pasos de deploy" si hay migraciones/SQL manual/env vars) — ver skill `release-versioning`.

## Glosario: "tickets" vs "entradas"

"Ticket" se usa para dos cosas distintas — ver skill `ticket-domain-glossary` antes de nombrar algo o escribir copy:

- **Lado productora (UI: "tickets")** — stock que la productora le compra a la plataforma: `StockPackage` (paquetes → pool; tabla `ticket_packages`), `MemberStockAllocation` (cupos por miembro; tabla `member_ticket_allocations`), "Disponibles" del sidebar. Se llamaban `TicketPackage`/`MemberTicketAllocation`: se renombraron solo en código con `@@map` (tablas y enums de Postgres sin cambios).
- **Lado asistente (UI: "entradas")** — `Order` (la compra) → `TicketOrder` (cada entrada emitida, 1 QR por unidad y fecha; pese al nombre **no** es una orden).
- **Puente** — `TicketType.quantity`: reserva pool de la productora y es lo que pueden comprar los asistentes.
- Código nuevo: `ticket` a secas = entrada del asistente; lo del lado productora lleva `stock` (`stockPackage`, `availableStock`…). La API externa de superadmin (`/api/superadmin/productoras/[id]/tickets`, keys `ticketPackages`) es contrato: no se renombra.

## Skills del dashboard (`.claude/skills/`)

Mapa ruta → componentes vivos → actions → `lib/api` → modelos, reglas y gotchas de cada módulo: `dashboard-shell-and-auth` (layout, nav real, sesión, `proxy.ts`, roles), `dashboard-data-loading` (convenciones de performance), `dashboard-events`, `dashboard-ticket-types`, `dashboard-event-sales`, `dashboard-invitations`, `dashboard-discounts-promotions`, `dashboard-validators`, `dashboard-reports`, `dashboard-settings`, `dashboard-venues-seat-maps`, `ticket-stock-flow`, `client-state-management`, `release-versioning`, `docs-site`. **Este repo tiene bastante código muerto** (navs viejas, `components/dashboard/event-details/index.tsx` y sus tabs): antes de editar un componente, verificar que la ruta realmente lo importa — las skills lo marcan.

## Wizard de creación de eventos

- `app/(dashboard)/dashboard/components/create-event-wizard/create-event-wizard.tsx` maneja todo el estado del wizard (6 pasos: Datos, Tipo, Fechas, Lugar, Imagen, Pagos) en memoria (`useState`), **sin persistencia** entre reloads/tabs. Antes usaba `sessionStorage` con una key fija (`ey_wizard_state`) — se quitó porque otro usuario logueado en el mismo navegador heredaba el borrador incompleto del anterior. Ver regla arriba.
- Al cerrar/recargar la pestaña con datos cargados (`wizardState.step1 !== null`) se muestra el warning nativo `beforeunload` como única protección contra pérdida de datos.
- El paso de "Pagos" (`step-7-payment-methods.tsx`, último paso, botón "Crear evento") ya no manda a `/dashboard/configuracion/metodos-de-pago` en una pestaña nueva cuando no hay métodos configurados — eso perdía el borrador del wizard al volver. En su lugar usa `AddPaymentMethodDialog` (`components/dashboard/add-payment-method-dialog.tsx`) embebido como modal: crea el método y lo selecciona automáticamente sin salir del wizard, tanto si no hay ninguno configurado como para agregar uno adicional.
- `AddPaymentMethodDialog` recibe solo `trigger` y `onCreated` opcionales (la productora y el creador salen de la sesión en la server action, nunca de props/cliente), para poder reutilizarlo embebido en el wizard además de en `/dashboard/configuracion/metodos-de-pago`. La vinculación de MercadoPago desde ahí abre un **popup** (ver sección "MercadoPago" abajo) justamente para no navegar fuera del wizard.
- Ya **no existe** un paso de "tipos de entrada" dentro del wizard (se quitó `step-7-ticket-type.tsx`). Al crear el evento aparece un dialog (¡Evento creado!) con dos acciones: "Crear tipo de entrada" (navega a `/dashboard/evento/[id]/ticket-types/new`) o "Ir al evento" — es una sugerencia opcional, no un paso forzado.

## Wizard de edición de evento

- `app/(dashboard)/dashboard/components/edit-event-wizard/edit-event-wizard.tsx` (usado en `/dashboard/evento/[id]/editar`) tiene **solo 3 pasos**: Datos, Fechas y Lugar. Guarda cada paso independiente contra el servidor (`updateEvent`) al tocar "Guardar cambios", no hay estado global que persistir.
- **A propósito** no incluye pasos de Tipo de evento (público/privado), Imagen, Estado ni Métodos de pago:
  - Categoría, edad mínima, restricciones, texto legal, sitio web y estado del evento se editan en `/dashboard/evento/[id]/detalles` ("Detalles y estado" en el hub). La vieja pestaña "Detalles" (`edit-event-form.tsx`/`details-tab.tsx`) se borró. Ver skill `dashboard-events`.
  - La imagen se edita en `/dashboard/evento/[id]/imagenes` (`components/dashboard/event-details/event-images-manager.tsx`, con `next/image`).
  - Los métodos de pago asignados se gestionan en la ruta `/dashboard/evento/[id]/metodos-de-pago` (`components/dashboard/event-details/payment-methods-tab.tsx` + `assign-payment-method-dialog.tsx`) — deliberadamente no se agregó ahí un modal de creación inline; queda fuera del wizard de edición.
  - El tipo de evento (público/privado) **no tiene UI de edición post-creación**: se saca a propósito porque cambiarlo genera conflictos con los tipos de entrada ya existentes, sobre todo si el evento ya tiene entradas emitidas.

## Stock de tickets (TicketType)

El manejo de stock de tickets funciona con un modelo **delta-based** (control de inventario tradicional):

- La cantidad inicial de un `TicketType` se define al crearlo ("Cantidad inicial").
- Luego, el stock se ajusta sumando o restando unidades (nunca se sobreescribe el valor absoluto directamente desde el formulario de edición).
- Cada ajuste queda registrado en la tabla `ticket_stock_movements`.

### Registro de movimientos (`TicketStockMovement`)

Cada movimiento almacena:

- `ticketTypeId`, `eventId`, `producerId` — contexto del ticket
- `performedById` — usuario que realizó el movimiento (FK a `User`)
- `type: StockMovementType` — `INCREASE` o `DECREASE`
- `delta` — cantidad ajustada (positivo o negativo)
- `previousQuantity` / `newQuantity` — estado antes y después
- `reason` — motivo opcional
- `createdAt` — timestamp

### Archivos clave

| Archivo                                                                                | Rol                                                                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `prisma/schema.prisma`                                                                 | Modelos `TicketStockMovement` y enum `StockMovementType`                                                           |
| `types/ticket-stock.ts`                                                                | Tipos TypeScript `TicketStockMovement`, `StockMovementType`                                                        |
| `lib/api/ticket-types.ts`                                                              | `adjustTicketTypeStock()` (transacción atómica: valida + actualiza + registra) y `getStockMovementsByTicketType()` |
| `lib/actions.ts`                                                                       | `adjustTicketStock()` (server action con auth) y `getTicketStockMovements()`                                       |
| `app/(dashboard)/dashboard/components/edit-ticket-type-form/edit-ticket-type-form.tsx` | Panel de control de stock con botones rápidos ±10/±20/±100 e input personalizado                                   |
| `app/(dashboard)/dashboard/components/stock-movement-log/stock-movement-log.tsx`       | Tabla de historial de movimientos (read-only)                                                                      |
| `app/(dashboard)/dashboard/evento/[id]/ticket-types/[ticketTypeId]/edit/page.tsx`      | Página de edición: carga historial y lo muestra bajo el formulario                                                 |
| `hooks/use-producer-stock-summary.ts`                                                  | Hook SWR (`useProducerStockSummary`) que alimenta el widget "Disponibles" del sidebar + `refreshProducerStockSummary()` |

### Validaciones (en la transacción `adjustTicketTypeStock`)

- No se puede reducir el stock por debajo de las unidades comprometidas: vendidas, invitaciones, transferencias sin confirmar y checkouts abiertos (`getCommittedUnits`). Toma el mismo lock de fila que las ventas.
- Sumar stock a un tipo `SOLDOUT` lo reabre (`ACTIVE`).
- No se puede agregar stock que supere el pool disponible de la productora.
- El stock no puede ser negativo.
- `cancelStockPackage` (`lib/api/superadmin/stock-packages.ts`) también valida contra el stock comprometido antes de cancelar un paquete — ver skill `ticket-stock-flow` para el detalle completo de validaciones, los gaps de autorización ya corregidos, y el diseño pendiente para cerrar condiciones de carrera entre mutaciones concurrentes del pool.

### Frescura del widget "Disponibles" (sidebar)

- `components/dashboard/producer-stock-widget.tsx` lee de `hooks/use-producer-stock-summary.ts` (SWR), no de un store de Zustand — ver skill `client-state-management` para la convención completa. El valor inicial lo calcula el layout del dashboard en el servidor (`getProducerAvailableStock`) y llega como `fallbackData`, así que el primer render no hace ningún round trip; el fetcher es `getProducerStockAvailableAction` (solo `available`).
- Todo componente cliente que dispare una mutación que cambie el pool (`StockPackage`), `TicketType.quantity` (crear, editar, ajustar stock, pausar/eliminar) o `MemberTicketAllocation` debe llamar `refreshProducerStockSummary()` después de la mutación exitosa, para que el widget se actualice al instante. Esto es solo para feedback rápido: el hook igual se revalida solo cada 120s y al volver el foco a la pestaña (`revalidateOnFocus`, como mucho una vez por minuto), así que un sitio que se olvide de llamarlo no deja el widget desactualizado para siempre — ver skill `ticket-stock-flow` para la lista completa de puntos de mutación y por qué esa red de seguridad es necesaria (hay mutaciones, como el webhook de MercadoPago y el panel superadmin, que no tienen ningún cliente al que avisarle). No bajar el intervalo: las server actions se ejecutan de a una por pestaña y un poll frecuente hace cola delante de las acciones del usuario.
- `generateSeatsForEventVenue` (`lib/api/seats.ts`) ya no escribe `TicketType.quantity` directo: calcula el delta contra la cantidad de asientos generados y llama a `adjustTicketTypeStock()`, así que generar/regenerar asientos valida contra el pool disponible y queda registrado en `TicketStockMovement` igual que cualquier otro ajuste.

## Mapas de venues y asientos (Venue / Seat maps)

Feature en desarrollo (branch `feat/venue-maps`) que permite crear un mapa de sala reutilizable (venue), asignar sus sectores a `TicketType` de un evento, y vender por asiento en vez de por cantidad genérica.

### Modelo de datos

- `Venue` — sala reutilizable de una productora (`widthCells`/`heightCells` = grilla del canvas).
- `VenueSector` — sector lógico (nombre + color), sin posición propia en el canvas.
- `VenueElement` — elemento visual del canvas (`ROW`, `STAGE`, `TABLE`, `TEXT`, `ENTRANCE`, `EXIT`). Un `ROW` guarda su config de butacas inline (`rowLabel`, `startNumber`, `seatCount`, `seatPattern`, `orderDirection`, `seatSpacing`); un `TABLE` guarda `tableCapacity`. Un elemento se asigna a un sector vía `sectorId`.
- `EventVenue` — asigna un `Venue` a un `Event` puntual (1:1 por evento).
- `EventSectorMapping` — mapea `VenueSector` → `TicketType` para ese `EventVenue` (define precio/tipo por sector).
- `Seat` — asiento generado a partir de un `VenueElement` tipo `ROW`/`TABLE` para un `EventVenue` concreto. Estados: `AVAILABLE`, `HELD`, `SOLD`, `BLOCKED`.

Los asientos **no existen hasta generarlos**: se crean a partir del mapa del venue + los mappings sector→ticketType de ese evento (`generateSeatsForEventVenue`). Regenerar requiere borrar los existentes primero, y no se pueden borrar asientos `SOLD`.

### Archivos clave

| Archivo                                                                  | Rol                                                                                          |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                   | Modelos `Venue`, `VenueSector`, `VenueElement`, `EventVenue`, `EventSectorMapping`, `Seat`     |
| `types/venue.ts`                                                         | Tipos de venue/sector/elemento (incluye `EditorSector`/`EditorElement` con `localId` para el editor) |
| `types/seat.ts`                                                          | Tipos de asiento y resultados de hold/venta                                                   |
| `lib/api/venues.ts`                                                      | CRUD de venues, `saveVenueMap()` (reemplaza sectors+elements atómicamente), mapping sector↔ticket |
| `lib/api/seats.ts`                                                       | `generateSeatsForEventVenue()`, `holdSeat()`/`releaseSeat()`/`sellSeat()` (updates atómicos condicionales para evitar TOCTOU), `releaseExpiredHolds()` |
| `app/(dashboard)/dashboard/venues/`                                      | Listado, alta y edición de venues (dashboard)                                                 |
| `app/(dashboard)/dashboard/components/venue-map-editor/`                 | Editor visual del mapa (canvas por celdas, toolbar, sidebar, store `use-venue-editor-store.ts`) |
| `components/seat-map/`                                                   | Render del mapa para selección de asientos (compra) — SVG + selección                         |

### Notas

- `holdSeat`/`sellSeat` usan `updateMany` con condición de estado en el `where` (no `findUnique` + `update`) para evitar condiciones de carrera cuando dos compradores intentan el mismo asiento a la vez.
- `TicketType.quantity` se sincroniza automáticamente a la cantidad de asientos generados por sector — pero **ya no** escribiendo `quantity` directo: `generateSeatsForEventVenue()` calcula el delta y llama a `adjustTicketTypeStock()` (ver sección "Stock de tickets"), así que generar/regenerar asientos valida contra el pool disponible de la productora y queda registrado en `TicketStockMovement` como cualquier otro ajuste.

## Manejo de estado cliente (Zustand vs SWR)

- **Zustand** — solo estado de UI local/efímero sin fuente de verdad en el servidor (ej. el buffer del editor de venues, `venue-map-editor/use-venue-editor-store.ts`).
- **SWR** — datos server-derived que deben mantenerse frescos ante mutaciones de múltiples orígenes (ej. `hooks/use-producer-stock-summary.ts`). Fetcher = server action existente que resuelve el scoping desde la sesión; key fija exportada + helper `refresh<Recurso>()`; polling/focus solo como red de seguridad.
- Convención completa (y por qué el cache de SWR no choca con la regla de `localStorage`): skill `client-state-management`.

## Migraciones de base de datos (Prisma Migrate)

Desde 2026-12-29 el schema se maneja **solo con migraciones** (`prisma/migrations/`). Antes se usaba `db push` y la carpeta de migraciones había quedado desfasada; se reemplazó por una línea base (`20261229000000_baseline`) generada desde el schema de ese momento.

- **Cambio de schema (local):** editar `prisma/schema.prisma` → `pnpm db:migrate --name <descripcion_en_snake_case>` (= `prisma migrate dev`, crea la shadow DB sola en el Postgres local). Commitear la carpeta de la migración junto con el cambio de schema.
- **Aplicar en otro entorno (producción/preview):** `pnpm db:deploy` (= `prisma migrate deploy`) con el `DATABASE_URL` de ese entorno. No corre automáticamente en el build de Vercel.
- **Estado:** `pnpm db:status`.
- **Guard:** `prisma.config.ts` bloquea `migrate dev`/`migrate reset`/`db push` contra cualquier host que no sea local (o `MIGRATE_DEV_ALLOWED_HOST`, para una branch de Neon de desarrollo). No desactivarlo.
- **Neon:** el CLI usa `DIRECT_URL ?? DATABASE_URL`; contra Neon setear `DIRECT_URL` al host **sin** `-pooler` (Migrate usa advisory locks que el pooler rompe). El runtime sigue con el `DATABASE_URL` pooled.
- Índices sobre tablas grandes (sin bloquear escrituras), renombres con `@@map` y cómo probar que no cambian la DB: skill `prisma-migrations`.
- No editar una migración ya aplicada en alguna base (Prisma guarda su checksum). Si hay que corregir algo, crear una migración nueva.
- La línea base tiene un ajuste manual al final (`ticket_orders.code` → `DROP NOT NULL`): Prisma genera `Int? @default(autoincrement())` como `SERIAL NOT NULL`, y sin ese ajuste reaplicar las migraciones desde cero no coincide con las bases reales.
- **Pasar una base existente (creada con `db push`) a migraciones**, una sola vez por base, con el `DATABASE_URL` de esa base:
  1. Verificar que la base coincide con la línea base: `pnpm prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` debe mostrar **solo** lo que agregan las migraciones posteriores a la línea base (ej. la tabla `mercadopago_accounts`). Si aparece cualquier otra diferencia, parar y revisar antes de seguir.
  2. Si existe el registro de la migración vieja: `echo "DELETE FROM \"_prisma_migrations\" WHERE migration_name = '20260513210851_init_producer_architecture';" | pnpm prisma db execute --stdin`
  3. `pnpm prisma migrate resolve --applied 20261229000000_baseline` (marca la línea base como aplicada sin ejecutarla).
  4. `pnpm db:deploy` (aplica las migraciones posteriores).

## MercadoPago (vinculación OAuth de cuentas de productoras)

Cada productora cobra las entradas en **su propia** cuenta de MercadoPago, **vinculada por OAuth** con la app (tipo marketplace) de EYTickets: la preferencia se crea con el token de esa cuenta. EYTickets **no retiene comisión** (no se usa `marketplace_fee`). **El modo viejo de Access Token pegado a mano se eliminó el 2026-12-29** (migración `20261230000000_remove_manual_mercadopago_tokens`: borró la columna `PaymentMethod.apiKey` y los métodos DIGITAL sin cuenta vinculada, y marcó a esas productoras con `Producer.mercadoPagoRelinkRequired` para que vean un banner hasta vincular). No reintroducirlo. La compra de stock (`StockPackage`) es otra cosa: cobra en la cuenta propia de EYTickets con `MP_EYTICKETS_ACCESS_TOKEN`.

- **Feature flag por env vars** (`lib/api/mercadopago-config.ts`, único punto de decisión): con `MP_OAUTH_CLIENT_ID` + `MP_OAUTH_CLIENT_SECRET` + `MP_TOKEN_ENCRYPTION_KEY` (32 bytes base64) + `MP_SITE_URL` cargadas → botón "Vincular con MercadoPago". Si falta alguna, MercadoPago **no está disponible** (no hay fallback): el diálogo de alta lo avisa y solo deja agregar transferencia. Opcionales: `MP_OAUTH_TEST_MODE=true` (usuarios de prueba), `MP_WEBHOOK_SECRET` (valida `x-signature`), `CRON_SECRET` (cron de renovación). Redirect URI a registrar en la app de MP: `${MP_SITE_URL}/api/mercadopago/oauth/callback`.
- **Tokens**: modelo `MercadoPagoAccount` (1:1 con un `PaymentMethod` DIGITAL), cifrados con AES-256-GCM (`lib/crypto/secret-box.ts`). **Solo** `lib/api/mercadopago-accounts.ts` lee/escribe tokens (`getSellerAccessToken`, refresh con `SELECT … FOR UPDATE` porque MP invalida el refresh token al primer uso). **NUNCA** seleccionar campos `*Enc` en queries que vuelvan al cliente: al cliente solo llega `SafePaymentMethod` (`types/payment-method.ts`, se arma con `toSafePaymentMethod` en `lib/api/payment-methods.ts`).
- **Flujo en popup, no redirect**: `ConnectMercadoPagoButton`/`useMercadoPagoLink` (`components/dashboard/connect-mercadopago-button.tsx`) abre `/api/mercadopago/oauth/start` en un popup → MP → `/api/mercadopago/oauth/callback` → `/vincular-mercadopago` (página fuera del dashboard) que avisa por `BroadcastChannel` (`lib/mercadopago-link-channel.ts`, con `flowId` por popup) y se cierra. Es popup porque el diálogo está embebido en el wizard de creación (estado solo en memoria). El `state` viaja en una cookie httpOnly cifrada y el callback exige que el usuario de la sesión sea el mismo que inició el flujo (computadoras compartidas).
- **Reconectar** conserva el método y sus eventos asignados, pero se rechaza si la cuenta de MP es distinta (evita desviar la plata de un evento en venta). Si MP responde 401 (app revocada), la cuenta queda `NEEDS_RECONNECT` y MP deja de mostrarse en el checkout (`checkoutEventPaymentsWhere()` en las queries públicas).
- **Renovación**: los tokens vencen a los 180 días. Cron diario `/api/cron/mercadopago-refresh` (`vercel.json`) renueva los que vencen en < 30 días; `getSellerAccessToken` refresca "lazy" como red de seguridad.
- **Banner de re-vinculación**: `Producer.mercadoPagoRelinkRequired` → `MercadoPagoRelinkBanner` en el layout del dashboard (solo para quien tiene `payment-methods:view`). `upsertLinkedAccount` lo apaga al vincular cualquier cuenta.
- **Checkout**: `createMercadoPagoOrder(orderId, buyerData)` (`lib/mercadopago.ts`) toma el monto de `Order.totalPrice` (calculado por `createSecureOrder`), **nunca** del cliente. El webhook (`app/api/mercadopago/pagos/route.ts`, `?o=<orderId>`) re-consulta el pago y valida orden (`external_reference`), cuenta (`collector_id`), monto y moneda antes de emitir.
- **Emitir entradas sin cobrar**: `markOrderAsPaid`/`issueTickets` viven en `lib/api/order-payment.ts` y **no** se exportan desde `lib/actions.ts` — todo lo exportado desde un archivo `"use server"` es un endpoint público. No volver a exportar ahí funciones que marquen órdenes pagadas o creen entradas sin validar sesión/pago.
- La guía `/docs/eventos/crear` ya describe la vinculación (paso "Pagos"); si cambia el flujo, actualizarla (skill `docs-site`).

## Documentación de usuario (`/docs`)

- `app/(website)/docs/` sirve una guía de usuario pública en `/docs` (URL sin el prefijo del route group), con layout propio (sin el `NavBar`/`Footer`/`PreFooter` de marketing) y un sidebar clásico de documentación generado desde `app/(website)/docs/nav-config.ts` (`DOCS_NAV`), no desde el filesystem.
- Cada guía documenta un flujo real del dashboard (ej. `eventos/crear` documenta el wizard de 6 pasos de arriba). Si cambiás labels, rutas o pasos de un flujo que ya tiene guía, hay que actualizar esa página en el mismo cambio — ver skill `docs-site` para el mapa completo guía↔archivos fuente y para la convención de componentes compartidos (`docs-ui.tsx`).
