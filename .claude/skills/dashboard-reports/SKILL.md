---
name: dashboard-reports
description: How producer reports work — the reports index (reportes), the detailed event report with charts (reportes/[eventId]) and the per-event summary (evento/[id]/reportes), all backed by getEventDetailedStats in lib/api/reportes.ts (many parallel Prisma + raw SQL queries, Argentina timezone, weighted-average stock cost). Documents what each metric means (QR count vs Order.quantity, invitations, attendance, WAC cost, profit, commissions) and the performance rules for adding report queries. Use when changing any report metric, chart, CSV export, or report query.
---

# Reportes

## Rutas

| Ruta | Datos | Componentes |
|---|---|---|
| `dashboard/reportes` | Admins: `getEventListForReports(producerId)`. Otros: `getEventListForReportsForMember` (scopeado por `EventMember`) | `reportes/components/event-report-list.tsx` (las filas navegan con `router.push`) |
| `dashboard/reportes/[eventId]` | `getEventDetailedStats(eventId, producerId)` o `getEventDetailedStatsForMember` | `EventDetailHeader`, `ExportCsvButton`, `EventStatsTable` (importado de `evento/[id]/reportes/components/`), gráficos recharts: daily, hourly, weekday, validation-hourly, validator-token y ticket-type |
| `evento/[id]/reportes` | Las mismas stats | Tabla + CSV + link al reporte detallado |

**Muerto:**
- `reportes/components/event-profit-table.tsx` y `profit-summary-cards.tsx`
- `reportes/[eventId]/components/payment-methods-panel.tsx`
- `getProfitReport*` (`lib/api/ticket-stock.ts`)

Los tipos viven en `types/reportes.ts`.

## `getEventDetailedStats` (`lib/api/reportes.ts`)

- Está envuelto en `cache()` (dedupe por request).
- La pertenencia se valida en la query 1: `event.findUnique({ where: { id: eventId, producerId } })`. Si devuelve null, no hay reporte.
- **SUPERADMIN** (sin productora): el índice lista los eventos de todas las productoras (`getEventListForReports(null)`) y el detalle usa la productora del evento.
- Las fechas y horas se agrupan en la zona horaria de Argentina (`DEFAULT_TIMEZONE`, `lib/timezone.ts`) con raw SQL `AT TIME ZONE`.
- En raw SQL, las columnas van entre comillas en camelCase (`"eventId"`, `"createdAt"`, `"isInvitation"`) porque los campos no tienen `@map`. Las tablas sí usan `@@map` (`orders`, `ticket_orders`, `validator_sessions`, `validator_tokens`).
- **BigInt:** `COUNT(*)` vuelve como `bigint`. Convertir con `Number()`. `SUM` de Decimal se castea a `FLOAT8` en SQL o se usa `parseFloat(decimal.toString())`.

## Definiciones de métricas (no cambiarlas sin hablarlo)

| Métrica | Definición |
|---|---|
| `totalTicketsSold` | `SUM(Order.quantity)` de órdenes PAID **sin** invitaciones (unidades compradas) |
| `ticketOrdersIssued` ("tickets vendidos" físicos) | Cantidad de `TicketOrder` (QR) de órdenes PAID sin invitación. Un evento de 2 fechas emite 2 QR por unidad |
| `invitationTickets` | QR de órdenes `isInvitation` |
| `totalTicketsIssued` | Vendidos + invitaciones (QR) |
| `validatedTickets` / `attendanceRate` | QR `VALIDATED` de órdenes PAID (invitaciones **incluidas**) / `totalTicketsIssued` |
| `totalOrders` | Todas las órdenes PAID, invitaciones incluidas |
| `wac` (costo) | Promedio ponderado del precio de los `StockPackage` no cancelados de la productora (stock "tickets", ver `ticket-domain-glossary`) |
| `estimatedCost` | `totalTicketsSold × wac` |
| `profit`, `margin` | Ingresos − costo; % sobre ingresos |
| `netTicketRevenue`, `ticketProfit` | Descuentan `serviceChargeAmount` |
| Comisiones por método | Ingresos trackeados por `paymentMethodId` × `commissionPercentage` |

## Performance

- Hoy son ~17 queries en un único `Promise.all`, más un `ticketType.findMany` secuencial después. El pool de `pg` tiene `max: 10`, así que varias esperan conexión.
- Nueve de las queries filtran `orders` por `eventId` + `status = 'PAID'` + `isInvitation`. Necesitan el índice `orders(eventId, status, isInvitation)`.
- La query 15 carga **cada entrada validada** con relaciones anidadas solo para contar por token en JS. Corresponde un `GROUP BY` en SQL.
- **Regla para agregar una métrica:** preferir sumarla con `FILTER (WHERE …)` a una query existente sobre la misma tabla antes que agregar otra query al `Promise.all`. Verificar con `PRISMA_QUERY_LOG=1` (ver `dashboard-data-loading`).
- Los gráficos (recharts) se importan eager en `reportes/[eventId]/page.tsx`. Candidato a `next/dynamic`.
