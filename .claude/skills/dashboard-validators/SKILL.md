---
name: dashboard-validators
description: How ticket validation (check-in at the door) works — validator tokens managed in the producer dashboard (evento/[id]/validadores), the separate validator app at /validar/[eventId] used by door staff without user accounts, validator sessions (api/validator-sessions, 12h expiry, 60s in-memory cache), atomic ticket validation and ValidationEvent audit rows, plus the remaining gaps (no dashboard UI to list/close individual sessions, no rate limit on the login by design). Use when touching validators, QR scanning, ticket validation/invalidation or validation stats.
---

# Validadores y check-in

Los validadores **no son usuarios**. La productora crea un **token** por evento, y el personal de puerta lo ingresa en la app `/validar/[eventId]`, que abre una sesión de validador.

## Dashboard: `evento/[id]/validadores` (`events:validators`)

- Carga `getTokensByEvent` y renderiza `dashboard/components/validators-table/validators-table.tsx`.
  - Editar notas y `isActive` → `updateValidatorToken`.
  - Borrar → `deleteTokenById` (vía `alert-remove`).
- `dashboard/components/new-token-dialog` crea tokens con `createValidatorToken`.
  - El código lo genera el cliente con `crypto.getRandomValues` (8 caracteres de `[A-Z0-9@!]`, con rejection sampling) y el server valida el formato.
  - Límite: `ProducerConfiguration.maxValidatorsPerEvent` (0 o vacío = sin límite) cuenta los tokens **activos** del evento.
- Incluye un link a `/validar/[id]`.
- Auth: el layout del evento valida la pertenencia; las actions de tokens usan `requireEventValidatorsManager` (con `{ write: true }` para mutar).

**Sesiones desde el dashboard:** no hay UI para listarlas ni cerrarlas una por una. La vieja (`validator-sessions-section`, `validators-tab`, `components/dashboard/validators-table.tsx`, `tokens-card`) estaba muerta y se borró junto con la action `getValidatorSessionsByEvent`. Para cortar el acceso de un validador, **desactivar el token**: cierra todas sus sesiones (`expireSessionsOfToken`).

## App de puerta: `app/(validacion)/validar/[eventId]/*`

- El validador ingresa el token y `handler.tsx` hace un POST a `app/api/validator-sessions/route.ts`.
- La ruta valida token + eventId + `isActive` + `endDate`. **Sin rate limit, a propósito:** son 38⁸ ≈ 4,3 billones de tokens posibles, el token tiene que ser de ese `eventId` y la respuesta es la misma ("Token inválido") si no existe o es de otro evento, así que la fuerza bruta no es viable (~10¹² requests por acierto). Revisar si alguna vez se acortan los tokens o se achica el alfabeto.
- Logout de la app: `endValidatorSession(sessionId)`, pública a propósito (el validador cierra **su** sesión; conocer el id es la prueba).
- Desactivar un token desde el dashboard (`updateValidatorToken`) también cierra sus sesiones abiertas (`expireSessionsOfToken`).
- La sesión vence en `min(endDate, ahora + 12h)`.
- El `sessionId` se guarda en `localStorage` con la key `validator_session_${eventId}`. Está scopeado por evento; es aceptable porque es un dispositivo de puerta, no un formulario de usuario.
- **Validar y desvalidar** (solo entradas del evento de la sesión de validador): `validateTicketById` / `invalidateTicketById` (`lib/actions.ts`) → `atomicValidateTicket` (`lib/api/ticket-orders.ts`).
  - Es un `updateMany` condicional (sin TOCTOU) que crea una fila `ValidationEvent` de auditoría.
  - `TicketOrder.validatedBy` apunta a la `ValidatorSession`.
- `getActiveSession` usa un cache en memoria de **60s** (`lib/cache/session-cache.ts`): una revocación tarda hasta 60s en aplicar.
- Otras piezas: `getValidatorStats`, `getSoldTicketsPaginatedValidatorAction`, `components/qr-scanner` (qr-scanner, solo en estas rutas).

## Modelos

- `ValidatorToken`: `token`, `eventId`, `notes`, `isActive`, `endDate`.
- `ValidatorSession`: `validatorTokenId`, `eventId`, `token`, `expiresAt`, `isActive`.
- `ValidationEvent`: `sessionId`, `ticketOrderId`, `eventId`, `action: ValidationAction`.
- `TicketOrder`: `validatedAt`, `validatedBy`.

## Gaps conocidos

- No hay UI viva para listar o revocar sesiones (código muerto, arriba).
- No hay rate limiting en `api/validator-sessions` contra fuerza bruta de tokens.
- El reporte "validadas por token" (skill `dashboard-reports`) usa el índice `ticket_orders(validatedBy)`.
