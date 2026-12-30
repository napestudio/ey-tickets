---
name: dashboard-settings
description: Map of the producer dashboard Configuración section — perfil, productora (producer data + superadmin-only producer configuration), usuarios (team members, roles, user invitations), notificaciones, métodos de pago (MercadoPago OAuth/manual, transfer, cash points of sale) and the legacy mercado-pago page, plus the dev-only versión page — with components, actions, role rules and payment-method constraints. Use when touching producer settings, team/user management, role assignment, user invitations, payment methods, or adding a new Configuración subpage.
---

# Configuración

Todas las subrutas van bajo `app/(dashboard)/dashboard/configuracion/`. `configuracion/page.tsx` redirige a `perfil`, y `configuracion/layout.tsx` es un passthrough. Los ítems de la nav están en `dashboard/lib/config/dashboard-navigation.tsx` (hijos de "Configuración"). Ojo con el orden de `DASHBOARD_ROUTE_RULES` (ver `dashboard-shell-and-auth`).

## Subpáginas

| Ruta | Quién | Componentes / datos |
|---|---|---|
| `perfil` | Todos | Solo lectura: sesión + productora (`getProducerById`). `ROLE_LABELS` no tiene MANAGER |
| `productora` | OWNER/ADMIN (límites: `maxValidatorsPerEvent` / `maxInvitesPerEvent`, 0 = sin límite, se aplican desde 2026-12-30) | `dashboard/components/productora-form` (`updateProducerDetailsAction` + `logo-uploader`, que sube con `lib/image-actions`). Solo `isSuperAdmin` ve `producer-config-form` (`updateProducerConfigurationAction`: `serviceCharge`, `maxValidatorsPerEvent`, `maxInvitesPerEvent`) |
| `usuarios` | Debería ser `users:view`, pero ver el bug de la regla de ruta | `getAllUsersByProducerId` + `getPendingInvitationsByUser(userId)` (solo las invitaciones que mandó el usuario actual). Componentes: `components/dashboard/invite-user-dialog.tsx`, `users-table.tsx` (+ `user-role-dialog`, `remove-user-alert`, `user-settings-dialog`, `role-badge`), `user-invitations-table.tsx` (+ `cancel-invitation-alert`) |
| `notificaciones` (huérfana) | Todos | `getAllUserConfiguration` → `dashboard/components/notifications-form` (`updateUserConfiguration`; crea la fila si falta). Los 4 booleans de `UserConfiguration` no se usan en ningún otro lado |
| `metodos-de-pago` | `payment-methods:view` (mismo bug de orden de reglas) | `page.tsx` exige `emailVerified` para agregar. `methods-loader.tsx`: `getMyPaymentMethods()` (devuelve `SafePaymentMethod[]`) + `getUsersByType(producerId, "SELLER")` → `components/dashboard/payment-methods-table.tsx`. Alta: `components/dashboard/add-payment-method-dialog.tsx` |
| `mercado-pago` | `settings:mercadopago` | Aviso estático: los tokens se movieron a Métodos de pago |
| `version` | Solo con `pnpm dev` | Página de versión (skill `release-versioning`) |

## Usuarios y roles

- **Invitar** (`createUserInvitation`):
  - Roles asignables: OWNER → ADMIN/MANAGER/SELLER; ADMIN → MANAGER/SELLER. La restricción es **solo de UI** (`invite-user-dialog.tsx`); la action no lo valida.
  - Crea una `Invitation` (token, `expiresAt`).
  - El registro con invitación crea el `ProducerMember` en `app/api/auth/[...nextauth]/options.ts`.
- **Cambiar rol** (`updateUserRole`) y **borrar** (`deleteUser`, que hace **hard delete** del `User`) no chequean sesión ni permisos (ver `dashboard-shell-and-auth`).
  - El efecto en la sesión del afectado es inmediato: el callback `jwt` relee la membresía en cada request.
- **`getUsersByProducerId`** (`lib/api/users.ts`) incluye el hash del `password`, que llega al cliente. Usar `select`/`omit` si tocás esa query.

## Métodos de pago

- **Tipos** (`PaymentType`):
  - `DIGITAL` = MercadoPago, **solo** vinculado por OAuth (`MercadoPagoAccount`). El Access Token manual y la columna `apiKey` se eliminaron el 2026-12-29; si la app OAuth no está configurada, MercadoPago no está disponible. Las productoras que perdieron sus métodos viejos ven `MercadoPagoRelinkBanner` (flag `Producer.mercadoPagoRelinkRequired`) hasta vincular.
  - `TRANSFER` = CBU, alias, email e instrucciones.
  - `CASH` = punto de venta atado a un usuario SELLER (`userId`). Se crea desde `dashboard/punto-de-venta` y **no** se lista acá.
- **Regla por evento** (`lib/api/payment-methods.ts`): como máximo 1 DIGITAL y 1 TRANSFER asignados; CASH sin límite.
- **Tokens:** ver la sección "MercadoPago" de CLAUDE.md.
  - Al cliente solo llega `SafePaymentMethod` (`types/payment-method.ts`, armado con `toSafePaymentMethod`).
  - **Nunca** seleccionar campos `*Enc` de `MercadoPagoAccount` en queries que vuelvan al cliente.
  - Solo `lib/api/mercadopago-accounts.ts` toca los tokens.
- **Auth de las actions:** `requirePaymentMethodActor`, `requireManageablePaymentMethod`, `requireEventOfActor` (`lib/actions.ts`). Toda action nueva de métodos de pago tiene que usarlos.
- **Asignación a eventos:** `evento/[id]/metodos-de-pago` (`components/dashboard/event-details/payment-methods-tab.tsx` + `assign-payment-method-dialog.tsx`, actions `assignPaymentMethodsToEvent` / `unassignPaymentMethodFromEvent`).

## Agregar una subpágina de Configuración

1. Crear `configuracion/<slug>/page.tsx`.
2. Agregar el hijo en `ALL_NAV_ITEMS`, con `requires` si hace falta.
3. Si necesita un permiso distinto de `settings:view`, agregar la regla en `DASHBOARD_ROUTE_RULES` **antes** de la regla genérica `^/dashboard/configuracion(/.*)?$`.
