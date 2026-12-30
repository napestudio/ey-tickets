---
name: dashboard-events
description: Map of the producer-dashboard event screens — home, events list (eventos), event overview hub (evento/[id]) and its action grid, edit wizard (editar), images (imagenes), venue map assignment (mapa), and creation wizard (nuevo-evento) — with the components that are actually rendered (event-overview, not the dead event-details/index tabs), the actions and lib/api loaders behind them, and event status/type rules. Use when changing any event list/detail/edit/creation screen or event-level loaders like getEventById/getEventForOverview/getAccessibleEvents.
---

# Eventos en el dashboard

## Inicio y listado

- **`dashboard/page.tsx`:** tiles estáticos de links; `dashboard/components/new-event-button` se muestra salvo para SELLER. No carga datos.
- **`dashboard/eventos/page.tsx`:**
  - Carga con `getAccessibleEvents({ id, producerId, role })` (`lib/api/eventos.ts`): filtra con `buildEventAccessFilter`, excluye DELETED y ordena por `createdAt desc`.
  - Renderiza `dashboard/eventos/handler.tsx` (cliente): búsqueda, estado, productora y orden, **todo en memoria**. Las filas navegan con `router.push`.
  - Cada fila es `components/dashboard/event-list-item.tsx`, con un dropdown: ver, editar (si ACTIVE/DRAFT), tipos de entrada.
- `getAccessibleEvents` también alimenta los dropdowns de `nuevo-codigo` y `codigos/[id]`. Si le agregás campos, acordate de que se serializa entero al cliente: usar `select`, nunca `include` de relaciones grandes (ver `dashboard-data-loading`).
- **Muerto:** `components/dashboard/events-display.tsx`, `stats-cards.tsx`, `event-stock-card.tsx`, `dashboard/components/event-filters.tsx`.

## Hub del evento: `evento/[id]/page.tsx`

- Carga `getEventForOverview(id)` (`lib/api/eventos.ts`, `cache()`, `select` liviano) y renderiza `components/dashboard/event-overview/index.tsx`.
- Si el evento está DELETED, redirige.
- `isEventOwner = can(user, "events:edit")` es un chequeo de **rol**, no de pertenencia a la productora.
- `event-overview-header.tsx`: badge de estado, copiar/ver link público, `components/dashboard/cancel-event-button.tsx` (→ `cancelEvent`).
- `event-action-grid.tsx`: 11 tiles con flags `ownerOnly` (requiere `events:edit`) y `publicOnly` (se ocultan en eventos PRIVATE).
  - Los tiles: Editar, Tipos de entradas (`/dashboard/evento/ticket-types/[id]`, ojo que esta ruta está **fuera** de `evento/[id]`), Invitaciones, Vender entrada*, Venta Rápida*, Imágenes, Entradas vendidas*, Validadores, Códigos de descuento*, Métodos de pago*, Reportes.
  - (*) = `publicOnly`.
- `evento/[id]/loading.tsx` aplica a todas las subrutas del evento.

**Código muerto ya borrado:** el viejo `EventDetails` con tabs (`components/dashboard/event-details/index.tsx`) y sus tabs `details-tab.tsx`, `edit-event-form.tsx`, `event-image-section.tsx` y `validators-tab.tsx`. Si algo de eso aparece en un diff viejo, no restaurarlo.
- Categoría, edad mínima, restricciones, texto legal, sitio web y estado se editan ahora en **`evento/[id]/detalles`** (`dashboard/components/event-details-form/`, `events:edit`, tile "Detalles y estado" del hub). Estados editables: DRAFT, ACTIVE y CONCLUDED; cancelar y borrar tienen sus propios botones.
- Los archivos de `event-details/` que **sí** se usan se importan uno por uno desde su ruta: `acciones-tab`, `event-images-manager`, `invitados-tab`, `payment-methods-tab`, `sold-tickets-tab`, `tickets-tab`, `transfer-orders-tab`.

## Editar (`evento/[id]/editar`)

- Chequea `can(events:edit)` y renderiza `dashboard/components/edit-event-wizard/edit-event-wizard.tsx`.
- 3 pasos (Datos, Fechas, Lugar); reutiliza tipos y pasos de `create-event-wizard`.
- Cada paso guarda por separado con `updateEvent` (`lib/actions.ts`), que recalcula `eventEndDate` con `computeEventEndDate(dates)`.
- Ver CLAUDE.md, "Wizard de edición": a propósito no incluye tipo, imagen, estado ni métodos de pago.

## Imágenes (`evento/[id]/imagenes`)

- Componente: `components/dashboard/event-details/event-images-manager.tsx`, que maneja la imagen principal y la miniatura. Usa `next/image` (`fill` + `sizes`), igual que las tarjetas de evento: las imágenes son de Cloudinary, que está en `images.remotePatterns`.
- Sube con `lib/image-actions.ts` (`uploadImage(formData, folder)` / `deleteImage`, Cloudinary) y después llama a `updateEvent`.
- Campos: `image`/`imagePublicId`, `thumbnailImage`/`thumbnailImagePublicId`, `featuredImage`/`featuredImagePublicId`.

## Mapa (`evento/[id]/mapa`)

- Es la única página de evento con chequeo real de pertenencia: compara `event.producerId` con la sesión.
- Usa `lib/api/venues` y `lib/api/ticket-types`, y renderiza `mapa/components/event-venue-setup.tsx`: asignar venue, mapear sectores, generar asientos. Llama a `refreshProducerStockSummary`.
- Ruta huérfana: no hay link desde el hub. Ver la skill `dashboard-venues-seat-maps`.

## Crear (`nuevo-evento`)

- Renderiza `dashboard/components/create-event-wizard/create-event-wizard.tsx`, con estado en memoria y **sin** persistencia. Ver CLAUDE.md y la guía `/docs/eventos/crear` (skill `docs-site`).
- Flujo: `uploadImage` → `createEventAndReturnId` (status `ACTIVE`) → `assignPaymentMethodsToEvent`. El paso de pagos embebe `AddPaymentMethodDialog`.
- `components/dashboard/create-event-form.tsx` está muerto.

## Reglas de negocio

- `Event.status` usa `GlobalStatus`: `DRAFT | ACTIVE | CONCLUDED | DELETED | CANCELED`. DELETED es un borrado lógico: toda lista filtra `status: { not: "DELETED" }`.
- `Event.eventType` (`PUBLIC | PRIVATE`) **no se edita después de crear**, a propósito: rompería los tipos de entrada existentes. Un evento PRIVATE oculta venta, descuentos y métodos de pago, y "canceladas" vuelve a invitados.
- `Event.dates` es un JSON string con las fechas del evento; `startDate`/`eventEndDate` se derivan de ahí.
- `Event.tickets` es `TicketOrder[]` (entradas emitidas), no tipos de entrada. Ver `ticket-domain-glossary`.

## Loaders y performance

- **Encabezado o hub:** `getEventHeader(id)` (`lib/api/eventos.ts`, `cache()`, solo columnas escalares). `getEventForOverview` es un alias.
- **Pantallas de venta:** `getEventForSale(id)`.
- **`getEventById`** (`cache()`) incluye producer, ticketTypes, eventPayments→paymentMethod y discountCode (ya no incluye `validatorToken`). Es **pesado**: solo para formularios que editan esas relaciones. Todavía lo usan descuentos, metodos-de-pago, invitados, editar y alta/edición de tipo de entrada. Ver `dashboard-data-loading`.
- **`getAccessibleEvents`** usa un `select` acotado. No volver a incluir `tickets` ni la productora completa.
- Hay también una action `getEventById` en `lib/actions.ts`: es un wrapper público y **sin auth**.
