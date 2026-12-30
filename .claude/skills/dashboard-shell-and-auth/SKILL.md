---
name: dashboard-shell-and-auth
description: How the producer dashboard shell works — the single dashboard layout, the sidebar nav config that is actually rendered (vs dead nav code), NextAuth JWT session + jwt callback, proxy.ts route gating, roles/permissions (OWNER/ADMIN/MANAGER/SELLER/SUPERADMIN), event access filters and the server-action auth helpers to reuse. Use when adding a dashboard route or nav item, touching login/session/roles/permissions, adding a server action that needs auth, or debugging "why can/can't this user see X".
---

# Shell del dashboard, sesión y permisos

## Layout (único)

- **No** existe `app/(dashboard)/layout.tsx`. El único layout es `app/(dashboard)/dashboard/layout.tsx`:
  1. `getSession()` → `redirect("/")` si no hay sesión.
  2. `getSidebarNav(session.user.role)` arma la navegación según los permisos.
  3. En paralelo: `getProducerHeader(producerId)` (nombre y logo, `cache()`) y `getProducerAvailableStock(producerId)`, que es el valor inicial del widget "Disponibles" y se pasa como `initialStockAvailable` a los dos sidebars. Para SUPERADMIN, sin productora, es `null` y el widget no se renderiza.
  4. Renderiza `components/dashboard/mobile-nav.tsx` (`MobileSidebar`) **y** `components/dashboard/side-bar.tsx` (`SideBar`). Los dos están montados siempre; uno se oculta por CSS.
  5. Todo va dentro de `SessionProvider` y `Toaster`. Si `!emailVerified`, muestra `dashboard/components/user-verification-toast`.
- El widget "Disponibles" (`components/dashboard/producer-stock-widget.tsx`) se renderiza dentro de ambos sidebars. Ver la skill `ticket-stock-flow`.

## Navegación: cuál es la real

- **Real:** `app/(dashboard)/dashboard/lib/config/dashboard-navigation.tsx`.
  - `ALL_NAV_ITEMS` define cada ítem con `requires: Permission`, y `getSidebarNav(role)` los filtra según los permisos del rol.
  - Los íconos son strings, mapeados en `side-bar.tsx`.
- **Código muerto, no editar:** `app/(dashboard)/dashboard/components/dashboard-navigation*`, `dashboard/data/menuData.ts`, `dashboard/components/settings-nav/`. `lib/data/nav-links.tsx` es la nav del sitio público.
- **Rutas sin link en la nav** (huérfanas, se llega por URL):
  - `codigos`, `nuevo-codigo`, `promociones/[eventId]`, `punto-de-venta`
  - `configuracion/notificaciones`, `configuracion/mercado-pago`
  - `evento/[id]/entradas`, `evento/[id]/mapa`, `evento/[id]/invitaciones/[orderId]`

Para agregar una ruta nueva hacen falta tres cosas: el ítem en `ALL_NAV_ITEMS` (si va en la nav), la regla en `DASHBOARD_ROUTE_RULES` (si necesita un permiso distinto del catch-all) y, si corresponde, el chequeo en la página o la action.

## Sesión (NextAuth v4, estrategia JWT)

- **`lib/auth/get-session.ts`:** `cache(() => getServerSession(authOptions))`. Se deduplica **por request**, no entre requests.
- **`app/api/auth/[...nextauth]/options.ts`:**
  - El callback `jwt` **consulta la DB en cada `getSession()`** (página, server action, poll) con **una** query: `getSessionMembership` (`lib/api/auth-membership.ts`, JOIN `"User"` ⋈ `producer_members` ⋈ `producers`). El mapeo a token vive en `mapMembershipToToken` (`lib/auth/session-membership.ts`, con test). No volver al `findUnique` anidado, que son 3 queries secuenciales.
  - Si el usuario ya no existe, devuelve `null`. Ojo: next-auth v4 igual arma en RSC una sesión sin `id`, rol ni productora (no desloguea), y la cookie se limpia recién en el próximo `/api/auth/session`. Sin rol no hay permisos, pero una página que solo chequee `session` renderiza con `user.id` undefined.
  - Se mapea `isSuperAdmin` → rol `"SUPERADMIN"`.
  - Por eso los cambios de rol o el borrado de un usuario aplican en el próximo request. **No agregar un TTL/cache que rompa eso** sin hablarlo con el usuario: hay computadoras compartidas (kiosco, mostrador).
- En RSC, `getServerSession` **no reescribe la cookie**. La cookie solo se renueva vía `/api/auth/session`, que llama el `SessionProvider` al montar y al volver el foco.
  - Eso desliza la expiración de 30 días y mantiene fresco el `role` que lee `proxy.ts`.
  - No sacar `SessionProvider` ni su `refetchOnWindowFocus`.
- **Campos de sesión** (`types/next-auth.d.tsx`): `id`, `producerId`, `producerStatus`, `role: AppRole`, `isSuperAdmin`, `emailVerified`. `producerStatus` (SUSPENDED/IN_DEBT) **no se aplica en ningún lado** todavía.

## `proxy.ts` (raíz) — NO es `middleware.ts`

- `withAuth` de next-auth, matcher `/dashboard/:path*`, `/ingresar`, `/registro/:path*`, `/admin/:path*`.
- Solo decodifica el JWT de la cookie: no hace queries.
- Comportamiento:
  - `/admin` exige SUPERADMIN.
  - Un usuario logueado que entra a `/ingresar`/`/registro` se redirige a `/dashboard`.
  - `/dashboard/*` pasa por `canAccessRoute(role, path)`; si falla, redirige a `/dashboard`.
- **Nunca** crear `middleware.ts` (regla de CLAUDE.md).

## Roles y permisos (`lib/route-permissions.ts`, `lib/permissions.ts`)

- **`AppRole`:** `OWNER | ADMIN | MANAGER | SELLER | SUPERADMIN`. OWNER, ADMIN y SUPERADMIN tienen los 16 permisos.
  - MANAGER: dashboard, `events:view/create/edit/sell/validators`, reports, venues, `settings:view`.
  - SELLER: dashboard, `events:view`, `events:sell`, `settings:view`.
- **`DASHBOARD_ROUTE_RULES`:** **gana el primer match**: cualquier regla nueva va **antes** de la genérica que la cubra. Usuarios (`users:view`) y métodos de pago (`payment-methods:view`) están antes de la regla genérica de `configuracion` (test en `lib/route-permissions.test.ts`).
- **Helpers en `lib/permissions.ts`:**
  - `can(user, perm)`, `isOrgAdmin` (OWNER/ADMIN), `isOrgManager`, `hasImplicitEventAccess`.
  - `buildEventAccessFilter(user)`: where de Prisma. SUPERADMIN `{}`; OWNER/ADMIN `{ producerId }`; MANAGER/SELLER solo eventos donde tienen un `EventMember`.
  - `assertEventBelongsToProducer(eventProducerId, user)`.
- **Dos tablas de membresía:**
  - `ProducerMember`: 1 por usuario (`userId @unique`), con `OrganizationRole`.
  - `EventMember`: por evento, con `EventRole` (`MANAGER|SELLER|VALIDATOR|VIEWER`; VALIDATOR y VIEWER no se usan).
  - **Gap:** ninguna UI crea `EventMember` (`assignUserToEvent` en `lib/api/event-members.ts` no tiene callers), así que un MANAGER o SELLER ve la lista de eventos vacía.
- **Validadores:** no son usuarios. Ver la skill `dashboard-validators`.

## Auth en server actions (`lib/actions.ts`, `"use server"`)

**Todo lo exportado desde un archivo `"use server"` es un endpoint público.** Toda action nueva tiene que resolver al usuario desde la sesión y validar que el recurso sea de su productora. Nunca confiar en un `producerId`/`userId` que llegue como argumento. Una action que solo se usa dentro del archivo **no se exporta**, y si no la usa nadie, se borra.

**Guards (`lib/auth/action-guards.ts`):** es un módulo normal, no `"use server"`, así que sus funciones no quedan expuestas como endpoints.
- `requireUser()` y `requirePermission(perm, options?)`. Con un permiso que no termina en `:view`, bloquea a las productoras suspendidas, salvo que se pase `{ allowBlockedProducer: true }`. Esa opción es solo para cerrar ventas ya hechas, como confirmar o cancelar una transferencia, y `requireEventAccess` acepta la misma.
- `requireProducerAdmin()`: OWNER/ADMIN o superadmin; devuelve el `producerId`.
- `requireEventAccess(eventId, perm)`: el evento existe, es de la productora y el rol tiene el permiso. Usa `getEventHeader`, que está cacheado, así que cuesta 0 queries si la página ya cargó el evento.
- `requireTicketTypeAccess`, `requireDiscountCodeAccess`, `requireTicketOrdersAccess` y `requireEventVenueAccess`: resuelven el evento desde la DB, nunca desde el cliente.
- En `lib/actions.ts` siguen los helpers locales `requireEventSeller`, `requirePaymentMethodActor`, `requireEventValidatorsManager` y `requireMemberManagement` (OWNER/ADMIN sobre un miembro de rol menor, nunca sobre sí mismo; reglas de roles asignables en `canAssignRole`).
- Alcance: chequean pertenencia a nivel productora + permiso del rol, **no** membresía por evento (`EventMember`).

**Errores para el usuario (`lib/user-error.ts`):** los guards tiran `UserError` (no autorizado, no encontrado, productora suspendida), igual que las validaciones de `lib/actions.ts` y de `lib/api` (stock, asientos, métodos de pago, límites).
- **Por qué:** en producción Next reemplaza el mensaje de cualquier error de una server action, pero conserva el `digest`, y `UserError` viaja ahí.
- **Server, en un `catch`:** `rethrowUnlessUserError(error, "…")`, que deja pasar el `UserError` y loguea el resto.
- **Cliente:** `getActionErrorMessage(error, fallback)`.
- Verificado con `pnpm build && pnpm start`: el toast muestra el mensaje de suspensión.
- **No** usar `error.message` en un toast.

**Páginas:** `app/(dashboard)/dashboard/evento/[id]/layout.tsx` llama a `requireEventPageAccess` (`lib/auth/page-guards.ts`, que responde 404 si falla) para **todas** las subrutas del evento. Las páginas fuera de ese árbol que reciben un id de evento (por ejemplo `evento/ticket-types/[eventId]`) lo llaman ellas mismas.

**Públicas a propósito** (no agregarles sesión de productora):
- Checkout: `getSingleEventBySlug`, `getOrderById` (URL con id no adivinable), `expireOrder`, `createFreeTicket`, `createTransferOrder`, `getServiceCharge`, `getSoldTicketsByType` (conteos).
- Registro e invitaciones por token: `registerUser`, `resetPassword`, `confirmNewPassword`, `getInvitationsById`, `getInvitationByToken`, `submitCustomizationForm`.
- Otras: `getActiveFeaturedEvents`, `holdSeatAction` / `releaseSeatAction`.
- **App de validadores:** se autentica con la sesión de validador (`ValidatorToken.getActiveSession(sessionId)`) y valida que el evento sea el de esa sesión (`validateTicketById`, `invalidateTicketById`, stats, listados).

**`getSession()`** devuelve `null` si la sesión no tiene `user.id` (usuario eliminado: el callback `jwt` devuelve `null` y next-auth igual arma una sesión vacía).

## Ver también

- `dashboard-data-loading`: cómo cargar datos sin que el dashboard se ponga lento.
- `ticket-domain-glossary`: "tickets" vs "entradas".
