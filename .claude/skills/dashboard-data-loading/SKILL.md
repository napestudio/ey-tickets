---
name: dashboard-data-loading
description: Performance conventions for loading data in the producer dashboard (Next.js App Router + Prisma 7 + Postgres/Neon) — which event loader to use (getEventHeader / getEventForSale / getEventById), narrow selects, Promise.all instead of await waterfalls, passing data to tabs as props, one groupBy instead of per-row server actions, required indexes for new where/orderBy columns, raw SQL with FILTER for reports, SWR fallbackData and polling budget, no router.refresh() after an action that already revalidates, skeleton loading.tsx, and how to measure queries per page with PRISMA_QUERY_LOG. Use when adding or changing any dashboard page, loader, server action used for reads, report query, or when something in the dashboard feels slow.
---

# Cargar datos en el dashboard sin hacerlo lento

Los clientes usan el dashboard en simultáneo y las tablas (`orders`, `ticket_orders`, `ticket_types`) tienen los datos de **todas** las productoras. Cada round trip a Neon suma latencia, y cada query sin índice escanea la plataforma entera.

## Reglas

### 1. Elegir el loader de evento correcto (`lib/api/eventos.ts`)

| Necesitás | Usar | No usar |
|---|---|---|
| Título, estado, tipo, dirección, imágenes, fechas, `producerId` (encabezado de página, hub, chequeo de pertenencia) | `getEventHeader(id)`: `cache()`, solo columnas escalares, sin Decimals. `getEventForOverview` es un alias | `getEventById` |
| Vender (tipos de entrada con precio como number, descuentos activos, cargo de servicio) | `getEventForSale(id)` | `getSingleEvent`, que trae **todas** las entradas emitidas del evento |
| Wizard de edición (`editar`): campos de los 3 pasos + provincia/ciudad de la productora | `getEventForEdit(id)` (1 query) | `getEventById` + `getProducerById` |
| Tipos de entrada del evento para un componente cliente (precio como number, por `position`) | `getTicketTypesForClient(id)` (`lib/api/ticket-types.ts`) | el `ticketTypes` de `getEventById` |
| Códigos de descuento activos de un evento | `getDiscountCodesByEvent(id)` (`lib/api/descuento-code.ts`) | el `discountCode` de `getEventById` |
| El evento con **todas** sus relaciones | `getEventById(id)`: pesado, 5–6 queries. Hoy ninguna página del panel lo necesita (solo `promociones`, que es un stub, y actions internas) | — |

Los componentes que reciben el evento declaran solo los campos que leen (`evento: Pick<Evento, "id" | "dates" | …>`), así tsc avisa si la página no los carga. No pasar `evento as unknown as Evento`: esconde campos faltantes hasta runtime.

Cada página `evento/[id]/*` llama `requireEventPageAccess(id)` además del layout (está cacheado: no suma queries y devuelve la sesión). No depender solo del chequeo del layout.

Las páginas importan los loaders desde `lib/api/*` directo. Las actions de `lib/actions.ts` son para mutaciones o para fetchers de SWR; si un loader devuelve `Decimal`, convertir a number (`serialize()` de `lib/serialize.ts` o un map explícito) antes de pasarlo a componentes cliente.

### 2. `select` acotado, nunca `include` de relaciones grandes

Todo lo que una página server pasa a un componente cliente se serializa al HTML. `getAccessibleEvents` incluía `tickets: { select: { id } }`, es decir, el id de cada entrada vendida de cada evento. **Nunca** incluir `tickets` / `orders` para contar: usar `_count`, `groupBy` o `aggregate`.

### 3. Sin cascadas de awaits

Todo lo que depende solo de `params` va en un único `Promise.all`:

```ts
const { id } = await params;
const [evento, firstPage] = await Promise.all([
  getEventHeader(id),
  getSoldTicketsPaginated(id, SOLD_TICKETS_FIRST_PAGE),
]);
if (!evento) return null;
```

- Los chequeos (membresía, permisos) también pueden ir en paralelo con la carga, siempre que el `redirect`/`notFound` se resuelva **antes** de renderizar.
- Los tabs reciben los datos por props. No hacer server components async anidados que vuelvan a consultar: eso genera una cascada (la página espera su query y recién después el tab arranca la suya). Ejemplos: `SoldTicketsTab`, `TransferOrdersTab`, `TicketsTab`.

### 4. Nada de N+1 de server actions desde el cliente

Si una lista de cards necesita stats, calcularlas en la página con **una** query (`groupBy`) y pasarlas por props. Ejemplo: `getTicketTypeSalesStats(eventId)` en `lib/api/ticket-types.ts`, que reemplazó un `getStats()` por card en `useEffect`.

Las server actions se ejecutan **de a una por pestaña**: N actions en paralelo terminan en serie, y hacen cola delante de las acciones del usuario.

### 5. Índices

Toda query nueva que filtre u ordene por una columna de `orders`, `ticket_orders`, `ticket_types` (u otra tabla que crece con las ventas) necesita un índice que la cubra.

Índices que ya existen (migración `20261229175406_add_dashboard_hot_path_indexes`):
- `orders(eventId, status, isInvitation)` y `orders(ticketTypeId, status)`
- `ticket_orders(eventId, status)`, `(eventId, createdAt)`, `(orderId)` y `(validatedBy)`
- `ticket_types(eventId)`
- `discount_codes(eventId)` y `validator_tokens(eventId)`

Postgres **no** indexa las FKs automáticamente. Para agregar índices en producción sin bloquear compras, ver la skill `prisma-migrations`.

### 6. Reportes y agregados: una query por tabla

Para sumar métricas sobre las mismas filas, extender una query existente con `COUNT(*) FILTER (WHERE …)` / `SUM(x) FILTER (…)` en lugar de agregar otra al `Promise.all`. El pool de `pg` tiene `max: 10`, y las queries de más esperan conexión. Ver la skill `dashboard-reports`.

Detalles de raw SQL:
- `COUNT` vuelve como `bigint`, así que convertir con `Number()`.
- Para sumar Decimal: `CAST(SUM(x) AS FLOAT8)`.
- Columnas entre comillas en camelCase; tablas con su nombre de `@@map`.

**Antes de refactorizar una query de métricas**, comparar contra la versión anterior en todos los eventos de la base local. Patrón usado: copia temporal de la función vieja + ruta dev temporal que compara ambos resultados normalizados, borradas antes del commit.

### 7. Sesión

`getSession()` (`lib/auth/get-session.ts`) está envuelta en `cache()` por request. El callback `jwt` hace **1** query (`getSessionMembership`, JOIN). No volver a un `findUnique` anidado (son 3 queries secuenciales) y no agregar TTL sin hablarlo con el usuario (ver `dashboard-shell-and-auth`).

### 8. Mutaciones: no renderizar dos veces

Una server action que llama a `revalidatePath` ya devuelve el árbol re-renderizado de la página actual. Llamar a `router.refresh()` después genera **un segundo render completo** (layout + página + sesión). Regla:
- Que la action revalide los paths correctos: con `"layout"` para cubrir las subrutas del evento, por ejemplo `revalidatePath(\`/dashboard/evento/${eventId}\`, "layout")`.
- Sacar el `router.refresh()`.
- Derivar el `eventId` en el server (de la DB), no confiar en el que manda el cliente.

### 9. Datos del cliente que se mantienen frescos (SWR)

Sembrar con `fallbackData` calculado en el servidor + `revalidateOnMount: false`, y pollear como mucho cada 120s (ver `client-state-management`). Ejemplo: widget "Disponibles", que el layout calcula con `getProducerAvailableStock`.

### 10. Estados de carga

- Cada sección tiene su `loading.tsx` con la forma de la página, armado con `components/dashboard/skeletons/page-skeletons.tsx` (`PageHeaderSkeleton`, `ButtonRowSkeleton`, `TableSkeleton`, `CardGridSkeleton`).
- **No** usar spinners `h-screen`: hacen saltar el contenido.
- El `loading.tsx` más cercano aplica a todas las subrutas sin uno propio. `evento/[id]/loading.tsx` cubre a todas las subrutas del evento que no tienen el suyo.

### 11. Bundle del cliente

- No importar librerías pesadas a nivel de módulo en componentes del shell (sidebar, layout).
- El widget de stock usaba gsap con 4 plugins en todas las páginas. Ahora usa la Web Animations API (`el.animate`).
- Lo que solo se usa en un click (exportar PDF o Excel) va con `await import()` (ver `lib/pdf-utils.ts`).
- Lo que solo se ve en una pantalla (gráficos) es candidato a `next/dynamic`.

## Medir

1. `PRISMA_QUERY_LOG=1 pnpm dev` imprime `[db] <ms> <sql>` por query (lo configura `lib/prisma.ts`).
2. Contar las queries de una request: anotar la cantidad de líneas del log, pedir la página, volver a contar. Para pedir páginas autenticadas en local se puede firmar una cookie de next-auth con el `NEXTAUTH_SECRET` local (`encode` de `next-auth/jwt`). El token **tiene que llevar `role`** (y `producerId`), porque `proxy.ts` lo lee directo de la cookie sin pasar por el callback `jwt`. Solo contra la base local.
3. Para lo que pasa en el navegador (server actions después de hidratar, errores de consola), usar Playwright (devDependency): contar los POST con header `next-action`.
4. La base local es chica: sirve para **contar** queries, no para medir el impacto de índices. Eso necesita una branch de Neon con datos reales y `EXPLAIN (ANALYZE, BUFFERS)`.

Medición de referencia (local, queries de render por carga completa, después de la tanda 1): `ventas` 12, `entradas` 8, `vender-entrada` 12, reporte de evento 18, el resto entre 5 y 9. Incluye los 3 agregados del widget de stock que calcula el layout.

## Gotcha de dev

Si en `pnpm dev` todas las rutas del dashboard de 3 segmentos o más dan **404**, aunque la página esté en `.next/dev/server/app-paths-manifest.json`, el cache de Turbopack (`.next/dev`) quedó corrupto (pasó después de cambiar de branch). Frenar `pnpm dev`, `rm -rf .next/dev` y reiniciar.
