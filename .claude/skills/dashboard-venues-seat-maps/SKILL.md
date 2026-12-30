---
name: dashboard-venues-seat-maps
description: Map of venue maps in the producer dashboard — venues list/new/edit pages, the visual map editor (Zustand store, cell canvas, sectors, rows/tables), assigning a venue to an event and mapping sectors to ticket types (evento/[id]/mapa), seat generation and the atomic hold/sell seat functions. Use when touching venues, the map editor, sector→ticket-type mapping, seat generation, or seat status. CLAUDE.md has the data model; this skill adds the route/component map and gotchas.
---

# Venues y mapas de asientos

El modelo de datos (`Venue`, `VenueSector`, `VenueElement`, `EventVenue`, `EventSectorMapping`, `Seat`) y las reglas de asientos están documentados en CLAUDE.md (sección "Mapas de venues y asientos"). Acá va el mapa de rutas y componentes.

## Rutas (permiso `venues:manage`, ítem "Mapas" de la nav)

| Ruta | Componentes | Datos / actions |
|---|---|---|
| `dashboard/venues` | `venue-list-client` | `getVenuesByProducerId` · `deleteVenueAction` |
| `dashboard/venues/new` | `new-venue-form` | `createVenueAction` |
| `dashboard/venues/[id]/edit` | `venue-editor-shell` → `dashboard/components/venue-map-editor/*` | Valida que el venue sea de la productora. `saveVenueMapAction` → `saveVenueMap()` (reemplaza sectores y elementos de forma atómica) |
| `evento/[id]/mapa` (`events:edit`; huérfana, sin link en el hub) | `evento/[id]/mapa/components/event-venue-setup.tsx` | Asignar venue, mapear sector → `TicketType`, generar o regenerar asientos (`generateSeatsAction` / `regenerateSeatsAction`). Llama a `refreshProducerStockSummary()` |

Las actions de venues en `lib/actions.ts` son el **patrón de auth de referencia** del repo: sesión + `session.user.producerId` + dueño del recurso.

## Editor (`dashboard/components/venue-map-editor/`)

- El store es Zustand: `use-venue-editor-store.ts`. Es un buffer local sembrado con `loadFromSaved` y no hace fetch propio (ver `client-state-management`).
- Usa @dnd-kit (se carga solo en esta ruta).
- **Performance:** los componentes leen el store **entero, sin selectores**, y rotar, escalar o redimensionar actualiza el store en cada `mousemove`. Eso re-renderiza canvas, sidebar y todos los elementos y asientos.
  - Al tocar el editor: usar selectores con `useShallow`, memoizar los nodos y throttlear a `requestAnimationFrame`.
  - Mantener la transformación en curso en un ref hasta el mouseup.

## Asientos

- **Generar:** `generateSeatsForEventVenue()` (`lib/api/seats.ts`) arma los asientos a partir del mapa y los mappings. **No** escribe `TicketType.quantity` directo: calcula el delta y llama a `adjustTicketTypeStock()` (skill `ticket-stock-flow`).
- **Regenerar** borra los asientos existentes; los `SOLD` no se pueden borrar.
- **`holdSeat` / `releaseSeat` / `sellSeat`:** `updateMany` con condición de estado en el `where`, que es atómico y no tiene TOCTOU. Seguir este patrón para cualquier transición de estado concurrente.
- **`releaseExpiredHolds()`:** libera los holds vencidos.
- `markOrderAsPaid` llama a `sellSeat` cuando la orden tiene `seatId` (ver `dashboard-event-sales`).
- Cancelar una entrada **no** libera su asiento.
- **Mapa del comprador** (`/eventos/[slug]/mapa`): `getPublicSeatMap()` + `components/seat-map/` (`seat-map-geometry.ts` replica la geometría del editor; si cambiás cómo el editor dibuja filas, mesas o bloques, actualizá ese archivo). Todavía **no** está conectado al checkout: ver `plans/seat-map-buyer-rethink.md` (rediseño pendiente).
