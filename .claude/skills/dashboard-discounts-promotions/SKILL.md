---
name: dashboard-discounts-promotions
description: Map of discount codes and promotions in the producer dashboard — the live per-event discount code UI (evento/[id]/descuentos), the orphaned global codes pages (codigos, codigos/[id], nuevo-codigo), and the promotions stub (promociones/[eventId]) — with actions, the misleading parameter names in the discount-code actions, how codes are validated at checkout, and the cross-tenant leak in getDiscountCodeByUserId. Use when touching discount codes, promo pricing, or the Promotion model.
---

# Códigos de descuento y promociones

## Rutas

| Ruta | Estado | Componentes / datos |
|---|---|---|
| `evento/[id]/descuentos` | **UI viva** (tile "Códigos de descuento", solo eventos PUBLIC) | `components/dashboard/event-details/acciones-tab.tsx` → `discount-code-dialog.tsx` + `remove-discount-code-alert.tsx`. Actions: `createDiscountCode`, `updateDiscountCode`, `deleteDiscountCode`. Hoy carga `getEventById` completo |
| `dashboard/codigos` | Huérfana | `getDiscountCodeByUserId(userId)` (`lib/api/descuento-code.ts`) → `dashboard/components/code-card` (que además llama a `getEventById` en un `useEffect`) |
| `dashboard/codigos/[id]` | Huérfana | `edit-discount-code-form` |
| `dashboard/nuevo-codigo` | Huérfana | `create-discount-code`, con un selector de eventos que sale de `getAccessibleEvents` |
| `dashboard/promociones/[eventId]` | **Stub**: solo imprime el `eventId` | El modelo `Promotion` (`PromotionType`, `PromotionStatus` ACTIVA/INACTIVA) no tiene lógica |

**Muerto/vacío:** `components/dashboard/event-details/discount-code-card.tsx` es un archivo vacío.

## Reglas

- `DiscountCode.discount` es un **porcentaje entero**. `status` usa `GlobalStatus`; borrar = `DELETED` (borrado lógico), y las queries filtran `status: { not: "DELETED" }`.
- El código se busca por `code` + `eventId` (`lib/api/descuento-code.ts`). El código **no es único** a nivel global, solo tiene sentido dentro del evento. Puede estar atado a un `ticketTypeId`.
- **La validación del descuento es solo server-side,** en `createSecureOrder` y `createCashOrder` (`lib/actions.ts`), con `priceOrder`/`activeDiscountPercent` (`lib/order-pricing.ts`). Nunca aceptar un precio o descuento calculado en el cliente.
- **Un código vale para 1 entrada por compra** (`MAX_UNITS_WITH_DISCOUNT_CODE`), exigido en el servidor; las pantallas solo lo reflejan. Antes era solo de UI y un request armado a mano conseguía el descuento sobre 10 entradas.
- **Nunca mandar los códigos de un evento a una página pública.** La página de la orden (`/orders/[id]`, sin login) los mandaba todos al navegador con su porcentaje; ahora `getOrderForCheckout` (`lib/api/orders.ts`) solo pasa el % del código aplicado. `getSingleEventBySlug` selecciona únicamente el `id` de los códigos (para saber si mostrar el campo).

## Gotchas

- **Los nombres de parámetros engañan:**
  - `updateDiscountCode(data, eventId)`: el segundo parámetro es en realidad el **id del código**.
  - `deleteDiscountCode(eventId)` recibe el id del código y hace borrado lógico.
  - Lo mismo con `getDiscountCodeById(eventId)`.
  
  Si tocás estas funciones, renombrá el parámetro a `discountCodeId`.
- **Fuga cross-tenant:** `getDiscountCodeByUserId(userId)` **ignora el `userId`** y devuelve los códigos no borrados de **todas** las productoras, sin paginar. `/dashboard/codigos` muestra datos de otras productoras. Hay que corregirlo antes de linkear esa ruta desde la nav.
- Las actions de descuento **no chequean sesión ni pertenencia** (ver `dashboard-shell-and-auth`).
