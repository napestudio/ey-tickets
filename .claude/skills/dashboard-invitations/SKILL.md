---
name: dashboard-invitations
description: Map of event invitations (invitados) in the producer dashboard — single and bulk CSV invites, "customizable" invites where the guest fills their own data via a token link, the invitation list, and editing an invitation order (invitaciones/[orderId]) — with components, actions (inviteUserToEvent, bulkInviteUsersToEvent, submitCustomizationForm, updateInvitationTicketOrders), capacity rules and known gaps. Use when touching guest invitations, free tickets sent by the producer, or the public /invitaciones/[token] form.
---

# Invitaciones (entradas sin cargo emitidas por la productora)

Una invitación es una `Order` con `isInvitation: true`, `status: PAID` y `totalPrice: 0`, más sus `TicketOrder` (QR). No es un usuario invitado a la productora: eso es `Invitation` en `configuracion/usuarios` (ver `dashboard-settings`).

## Rutas

| Ruta | Componentes | Datos / actions |
|---|---|---|
| `evento/[id]/invitados` | `components/dashboard/add-invitation-dialog.tsx` (incluye `bulk-invitation-import.tsx`), `components/dashboard/event-details/invitados-tab.tsx` → `SoldTicketsTable` | `getSoldTicketCountsByTypeAction`. Con `?lista=1` también carga `getSoldTicketsPaginated({ onlyInvitations, excludeCanceled })`. Actions: `inviteUserToEvent`, `bulkInviteUsersToEvent` |
| `evento/[id]/invitaciones/[orderId]` (huérfana; protegida por el layout del evento) | `components/dashboard/ticket-bulk-edit-form.tsx` | `getOrderWithTickets` → `updateInvitationTicketOrders` (siempre redirige a `/dashboard/eventos` desde un `finally`). Queda read-only cuando `customizedAt` ya está seteado |
| `/invitaciones/[token]` (pública, fuera del dashboard) | Formulario para que el invitado cargue sus datos | `submitCustomizationForm` |

## Reglas de `inviteUserToEvent` (`lib/actions.ts`)

- **Auth:** `requireEventAccess(eventId, "events:edit")`. El tipo de entrada tiene que ser de ese evento, y `status` y `totalPrice` se fuerzan a `PAID` y 0, sin importar lo que mande el cliente.
- **Límite:** `ProducerConfiguration.maxInvitesPerEvent` (0 o vacío = sin límite) limita la suma de `Order.quantity` de invitaciones PAID del evento. El bulk valida el total del archivo antes de empezar.
- **Capacidad:** compara `TicketType.quantity` contra la suma de `Order.quantity` PAID del tipo, con las invitaciones incluidas. Esa query necesita índice en `orders(ticketTypeId, status)`.
- **Invitación "personalizable":** si faltan nombre **y** apellido, se setea `Order.customizationToken`, se le manda un mail al invitado y el invitado completa sus datos en `/invitaciones/[token]`. Si están los datos, el mail con los QR sale en el momento.
- **Emails:** se envían inline. La action espera a Resend.

## Bulk (`bulkInviteUsersToEvent`)

Procesa las filas **una por una**, llamando a `inviteUserToEvent` por fila. Cada fila hace:
- sesión
- chequeo de capacidad
- creación de la orden y sus entradas
- dos `revalidatePath`
- el mail

Con cientos de filas puede tardar mucho, o pegar en el timeout de Vercel, y bloquea la cola de server actions del tab. Mejoras pendientes (batch 2): validar la capacidad una sola vez, `createMany` y mandar los emails con `after()`.

## Gaps conocidos

- `invitaciones/[orderId]`: la protege el layout del evento, y la orden tiene que ser una invitación de ese evento (si no, 404).
