import { prisma } from "../prisma";
import { cache } from "react";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";
import type {
  EventDetailedStats,
  TicketTypeBreakdown,
  HourlySalesPoint,
  DailySalesPoint,
  WeekdaySalesPoint,
  PaymentMethodInfo,
  ValidationHourlyPoint,
  ValidatorTokenBreakdown,
} from "@/types/reportes";

const WEEKDAY_LABELS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

type RevenueByPaymentMethodRow = {
  paymentMethodId: string | null;
  order_count: bigint;
  revenue: number;
};

type HourlyRawRow = {
  hour: number;
  order_count: bigint;
  tickets_sold: bigint;
  revenue: number;
};

type DailyRawRow = {
  date: string;
  order_count: bigint;
  tickets_sold: bigint;
  revenue: number;
};

type WeekdayRawRow = {
  weekday: number;
  order_count: bigint;
  tickets_sold: bigint;
};

type ValidationHourlyRawRow = {
  hour: number;
  validated_count: bigint;
};

type OrderTotalsRow = {
  total_orders: bigint;
  tickets_sold: bigint;
  revenue: number;
  discounted_orders: bigint;
  discounts: number;
  service_charges: number;
};

type TicketOrderTotalsRow = {
  validated: bigint;
  issued_sold: bigint;
  issued_invitations: bigint;
};

type TicketTypeSalesRow = {
  ticketTypeId: string;
  title: string | null;
  type: string | null;
  tickets_sold: bigint;
  revenue: number;
};

type ValidationByTokenRow = {
  tokenId: string | null;
  notes: string | null;
  token: string | null;
  validated_count: bigint;
};

export const getEventDetailedStats = cache(
  async (
    eventId: string,
    producerId: string
  ): Promise<EventDetailedStats | null> => {
    // 12 parallel queries (was 17 + 1 sequential). Aggregates over the same
    // rows are merged with FILTER (...) — keep it that way when adding
    // metrics instead of adding another query (pg pool max is 10).
    const [
      event,
      packageGroups,
      orderTotalsRows,
      ticketTypeSalesRows,
      ticketOrderTotalsRows,
      hourlyRaw,
      dailyRaw,
      weekdayRaw,
      eventPayments,
      revenueByPaymentMethodRaw,
      validationHourlyRaw,
      validationByTokenRaw,
    ] = await Promise.all([
      // 1. Event metadata + access guard (producerId ensures ownership)
      prisma.event.findUnique({
        where: { id: eventId, producerId },
        select: { id: true, title: true, status: true, dates: true },
      }),
      // 2. Ticket packages → WAC calculation (same pattern as getProfitReport)
      prisma.stockPackage.groupBy({
        by: ["status"],
        _sum: { quantity: true, totalPrice: true },
        where: { producerId, status: { not: "CANCELED" } },
      }),
      // 3. Order totals over the event's PAID orders:
      // - total_orders: ALL paid orders, invitations included (business
      //   rule: "Órdenes totales son todas las órdenes completadas").
      // - tickets_sold / revenue / discounted_orders / discounts /
      //   service_charges: sold orders only (no invitations).
      prisma.$queryRaw<OrderTotalsRow[]>`
        SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(quantity) FILTER (WHERE NOT "isInvitation"), 0) AS tickets_sold,
          CAST(COALESCE(SUM("totalPrice") FILTER (WHERE NOT "isInvitation"), 0) AS FLOAT8) AS revenue,
          COUNT(*) FILTER (WHERE NOT "isInvitation" AND ("hasCode" OR "hasPromo")) AS discounted_orders,
          CAST(COALESCE(SUM("discountAmount") FILTER (WHERE NOT "isInvitation"), 0) AS FLOAT8) AS discounts,
          CAST(COALESCE(SUM("serviceChargeAmount") FILTER (WHERE NOT "isInvitation"), 0) AS FLOAT8) AS service_charges
        FROM orders
        WHERE "eventId" = ${eventId}
          AND status = 'PAID'
      `,
      // 4. Sales grouped by ticket type (sold orders only), with the type's
      // title/type joined in (no follow-up query).
      prisma.$queryRaw<TicketTypeSalesRow[]>`
        SELECT
          o."ticketTypeId" AS "ticketTypeId",
          tt.title AS title,
          tt.type::text AS type,
          COALESCE(SUM(o.quantity), 0) AS tickets_sold,
          CAST(COALESCE(SUM(o."totalPrice"), 0) AS FLOAT8) AS revenue
        FROM orders o
        LEFT JOIN ticket_types tt ON tt.id = o."ticketTypeId"
        WHERE o."eventId" = ${eventId}
          AND o.status = 'PAID'
          AND o."isInvitation" = false
        GROUP BY o."ticketTypeId", tt.title, tt.type
      `,
      // 5. Physical QR counts (TicketOrder) of PAID orders:
      // - validated: every scanned QR, sold or invited — validators at the
      //   door don't distinguish, so this includes invitations.
      // - issued_sold: "Tickets vendidos" = every QR that was paid for (one
      //   per event date per unit: 3 entradas × 2 fechas = 6 QRs), not the
      //   purchase-order quantity.
      // - issued_invitations: "Invitaciones" = every QR issued from
      //   add-invitation-dialog (same one-per-date-per-unit rule).
      prisma.$queryRaw<TicketOrderTotalsRow[]>`
        SELECT
          COUNT(*) FILTER (WHERE t.status = 'VALIDATED') AS validated,
          COUNT(*) FILTER (WHERE NOT o."isInvitation") AS issued_sold,
          COUNT(*) FILTER (WHERE o."isInvitation") AS issued_invitations
        FROM ticket_orders t
        JOIN orders o ON o.id = t."orderId"
        WHERE t."eventId" = ${eventId}
          AND o.status = 'PAID'
      `,
      // 8. Sales by hour of day (Argentina timezone)
      // Column names use camelCase because no @map is set on Order fields
      prisma.$queryRaw<HourlyRawRow[]>`
        SELECT
          EXTRACT(HOUR FROM "createdAt" AT TIME ZONE ${DEFAULT_TIMEZONE})::int AS hour,
          COUNT(*) AS order_count,
          SUM(quantity) AS tickets_sold,
          COALESCE(SUM(CAST("totalPrice" AS FLOAT8)), 0) AS revenue
        FROM orders
        WHERE "eventId" = ${eventId}
          AND status = 'PAID'
          AND "isInvitation" = false
        GROUP BY hour
        ORDER BY hour
      `,
      // 9. Sales by calendar day (Argentina timezone)
      prisma.$queryRaw<DailyRawRow[]>`
        SELECT
          TO_CHAR(DATE("createdAt" AT TIME ZONE ${DEFAULT_TIMEZONE}), 'YYYY-MM-DD') AS date,
          COUNT(*) AS order_count,
          SUM(quantity) AS tickets_sold,
          COALESCE(SUM(CAST("totalPrice" AS FLOAT8)), 0) AS revenue
        FROM orders
        WHERE "eventId" = ${eventId}
          AND status = 'PAID'
          AND "isInvitation" = false
        GROUP BY date
        ORDER BY date
      `,
      // 10. Sales by day of week (0=Sunday, 6=Saturday)
      prisma.$queryRaw<WeekdayRawRow[]>`
        SELECT
          EXTRACT(DOW FROM "createdAt" AT TIME ZONE ${DEFAULT_TIMEZONE})::int AS weekday,
          COUNT(*) AS order_count,
          SUM(quantity) AS tickets_sold
        FROM orders
        WHERE "eventId" = ${eventId}
          AND status = 'PAID'
          AND "isInvitation" = false
        GROUP BY weekday
        ORDER BY weekday
      `,
      // 11. Payment methods configured for this event
      prisma.eventPayment.findMany({
        where: { eventId },
        include: {
          paymentMethod: {
            select: {
              id: true,
              name: true,
              type: true,
              commissionPercentage: true,
            },
          },
        },
      }),
      // 12. Actual revenue grouped by paymentMethodId (null = untracked)
      prisma.$queryRaw<RevenueByPaymentMethodRow[]>`
        SELECT
          "paymentMethodId",
          COUNT(*) AS order_count,
          COALESCE(SUM(CAST("totalPrice" AS FLOAT8)), 0) AS revenue
        FROM orders
        WHERE "eventId" = ${eventId}
          AND status = 'PAID'
          AND "isInvitation" = false
        GROUP BY "paymentMethodId"
      `,
      // 14. Validations grouped by hour of day (Argentina timezone) — when
      // people actually walked in, as opposed to when they bought.
      prisma.$queryRaw<ValidationHourlyRawRow[]>`
        SELECT
          EXTRACT(HOUR FROM t."validatedAt" AT TIME ZONE ${DEFAULT_TIMEZONE})::int AS hour,
          COUNT(*) AS validated_count
        FROM ticket_orders t
        JOIN orders o ON o.id = t."orderId"
        WHERE t."eventId" = ${eventId}
          AND t.status = 'VALIDATED'
          AND t."validatedAt" IS NOT NULL
          AND o.status = 'PAID'
        GROUP BY hour
        ORDER BY hour
      `,
      // 15. Validated QRs grouped by the ValidatorToken (door/device) whose
      // session scanned them. tokenId NULL = validated without a session.
      prisma.$queryRaw<ValidationByTokenRow[]>`
        SELECT
          vt.id AS "tokenId",
          vt.notes AS notes,
          vt.token AS token,
          COUNT(*) AS validated_count
        FROM ticket_orders t
        JOIN orders o ON o.id = t."orderId"
        LEFT JOIN validator_sessions s ON s.id = t."validatedBy"
        LEFT JOIN validator_tokens vt ON vt.id = s."validatorTokenId"
        WHERE t."eventId" = ${eventId}
          AND t.status = 'VALIDATED'
          AND o.status = 'PAID'
        GROUP BY vt.id, vt.notes, vt.token
      `,
    ]);

    const orderTotals = orderTotalsRows[0];
    const ticketOrderTotals = ticketOrderTotalsRows[0];
    const totalOrders = Number(orderTotals?.total_orders ?? 0);
    const discountedOrders = Number(orderTotals?.discounted_orders ?? 0);
    const validatedTickets = Number(ticketOrderTotals?.validated ?? 0);
    const ticketOrdersIssued = Number(ticketOrderTotals?.issued_sold ?? 0);
    const invitationTicketOrdersIssued = Number(
      ticketOrderTotals?.issued_invitations ?? 0
    );

    if (!event) return null;

    let eventDatesCount = 1;
    try {
      const parsedDates = event.dates ? JSON.parse(event.dates) : null;
      if (Array.isArray(parsedDates) && parsedDates.length > 0) {
        eventDatesCount = parsedDates.length;
      }
    } catch {
      eventDatesCount = 1;
    }

    // ── WAC calculation ──────────────────────────────────────────────────────
    let wacNumerator = 0;
    let wacDenominator = 0;

    for (const group of packageGroups) {
      const qty = group._sum.quantity ?? 0;
      const cost = parseFloat((group._sum.totalPrice ?? 0).toString());
      wacNumerator += cost;
      wacDenominator += qty;
    }

    const wac = wacDenominator > 0 ? wacNumerator / wacDenominator : 0;

    // ── Event totals ─────────────────────────────────────────────────────────
    const totalRevenue = Number(orderTotals?.revenue ?? 0);
    const totalTicketsSold = Number(orderTotals?.tickets_sold ?? 0);
    const estimatedCost = totalTicketsSold * wac;
    const profit = totalRevenue - estimatedCost;
    const margin = totalRevenue > 0 ? (profit / totalRevenue) * 100 : null;

    const totalDiscountsGiven = Number(orderTotals?.discounts ?? 0);
    const totalServiceCharges = Number(orderTotals?.service_charges ?? 0);
    const netTicketRevenue = totalRevenue - totalServiceCharges;
    const ticketProfit = netTicketRevenue - estimatedCost;
    const averageTicketPrice =
      totalTicketsSold > 0 ? totalRevenue / totalTicketsSold : 0;
    // Invitaciones: physical QRs issued from add-invitation-dialog, not a
    // sum of Order.quantity — one QR per event date per unit invited.
    const invitationTickets = invitationTicketOrdersIssued;
    // Entradas emitidas: 100% of physical QRs for the event (sold +
    // invited), one per event date per unit — not a sum of purchase units
    // (ticketOrdersIssued/totalTicketsSold only match this when the event
    // has a single date).
    const totalTicketsIssued = ticketOrdersIssued + invitationTicketOrdersIssued;
    // Attendance is measured against every QR issued, sold or invited —
    // validators scan both the same way at the door.
    const attendanceRate =
      totalTicketsIssued > 0
        ? (validatedTickets / totalTicketsIssued) * 100
        : null;

    // ── Ticket type breakdown ────────────────────────────────────────────────
    const ticketTypeBreakdown: TicketTypeBreakdown[] = ticketTypeSalesRows
      .map((row) => {
        const ticketsSold = Number(row.tickets_sold);
        const revenue = Number(row.revenue);
        const avgPrice = ticketsSold > 0 ? revenue / ticketsSold : 0;
        const sharePercent =
          totalTicketsSold > 0 ? (ticketsSold / totalTicketsSold) * 100 : 0;
        return {
          ticketTypeId: row.ticketTypeId,
          ticketTypeTitle: row.title ?? "Sin nombre",
          ticketTypeType: row.type ?? "NORMAL",
          ticketsSold,
          revenue,
          avgPrice,
          sharePercent,
        };
      })
      .sort((a, b) => b.ticketsSold - a.ticketsSold);

    // ── Hourly sales (BigInt → number conversion) ────────────────────────────
    const hourlySales: HourlySalesPoint[] = hourlyRaw.map((row) => ({
      hour: Number(row.hour),
      orderCount: Number(row.order_count),
      ticketsSold: Number(row.tickets_sold),
      revenue: Number(row.revenue),
    }));

    // ── Daily sales ──────────────────────────────────────────────────────────
    const dailySales: DailySalesPoint[] = dailyRaw.map((row) => ({
      date: row.date,
      orderCount: Number(row.order_count),
      ticketsSold: Number(row.tickets_sold),
      revenue: Number(row.revenue),
    }));

    const dates = dailySales.map((d) => d.date);
    const earliest = dates.length > 0 ? dates[0] : null;
    const latest = dates.length > 0 ? dates[dates.length - 1] : null;

    // ── Weekday sales (fill all 7 days, Sun→Sat) ─────────────────────────────
    const weekdayMap = new Map(
      weekdayRaw.map((row) => [Number(row.weekday), row])
    );
    const weekdaySales: WeekdaySalesPoint[] = Array.from(
      { length: 7 },
      (_, i) => {
        const row = weekdayMap.get(i);
        return {
          weekday: i,
          label: WEEKDAY_LABELS[i],
          orderCount: row ? Number(row.order_count) : 0,
          ticketsSold: row ? Number(row.tickets_sold) : 0,
        };
      }
    );

    // ── Validation hourly (when people walked in, not when they bought) ─────
    const validationHourly: ValidationHourlyPoint[] = validationHourlyRaw.map(
      (row) => ({
        hour: Number(row.hour),
        validatedCount: Number(row.validated_count),
      })
    );

    // ── Validation by token/door (query 15) ──────────────────────────────────
    let validatedWithoutSession = 0;
    const validationByToken: ValidatorTokenBreakdown[] = [];
    for (const row of validationByTokenRaw) {
      const count = Number(row.validated_count);
      if (!row.tokenId || !row.token) {
        validatedWithoutSession += count;
        continue;
      }
      validationByToken.push({
        tokenId: row.tokenId,
        label: row.notes || `Token ${row.token.slice(0, 8)}`,
        validatedCount: count,
      });
    }
    validationByToken.sort(
      (a, b) =>
        b.validatedCount - a.validatedCount || a.label.localeCompare(b.label)
    );
    if (validatedWithoutSession > 0) {
      validationByToken.push({
        tokenId: "none",
        label: "Sin validador asignado",
        validatedCount: validatedWithoutSession,
      });
    }

    // ── Actual revenue per payment method (from query 12) ────────────────────
    const revenueByPmMap = new Map<string | null, { revenue: number; orders: number }>();
    for (const row of revenueByPaymentMethodRaw) {
      revenueByPmMap.set(row.paymentMethodId, {
        revenue: Number(row.revenue),
        orders: Number(row.order_count),
      });
    }

    const untrackedEntry = revenueByPmMap.get(null);
    const revenueUntracked = untrackedEntry?.revenue ?? 0;
    const ordersUntracked = untrackedEntry?.orders ?? 0;

    // ── Payment method commission data ────────────────────────────────────────
    const paymentMethods: PaymentMethodInfo[] = eventPayments.map((ep) => {
      const pm = ep.paymentMethod;
      const commissionPercentage = pm.commissionPercentage ?? null;

      // Actual tracked data for this method
      const tracked = revenueByPmMap.get(pm.id);
      const revenueTracked = tracked?.revenue ?? 0;
      const ordersTracked = tracked?.orders ?? 0;
      const commissionActual =
        commissionPercentage !== null
          ? revenueTracked * (commissionPercentage / 100)
          : 0;

      // Scenario: if 100% of total revenue went through this method
      const commissionCostIfAll =
        commissionPercentage !== null
          ? totalRevenue * (commissionPercentage / 100)
          : 0;
      const netProfitIfAll = profit - commissionCostIfAll;
      const marginIfAll =
        totalRevenue > 0 ? (netProfitIfAll / totalRevenue) * 100 : null;

      return {
        paymentMethodId: pm.id,
        name: pm.name ?? null,
        type: pm.type,
        commissionPercentage,
        revenueTracked,
        ordersTracked,
        commissionActual,
        commissionCostIfAll,
        netProfitIfAll,
        marginIfAll,
      };
    });

    return {
      eventId: event.id,
      eventTitle: event.title,
      eventStatus: event.status,
      eventDatesCount,
      totalOrders,
      totalTicketsSold,
      averageTicketPrice,
      validatedTickets,
      ticketOrdersIssued,
      attendanceRate,
      invitationTickets,
      totalTicketsIssued,
      discountedOrders,
      totalRevenue,
      estimatedCost,
      profit,
      margin,
      wac,
      totalDiscountsGiven,
      totalServiceCharges,
      netTicketRevenue,
      ticketProfit,
      ticketTypeBreakdown,
      hourlySales,
      dailySales,
      weekdaySales,
      validationHourly,
      validationByToken,
      paymentMethods,
      revenueUntracked,
      ordersUntracked,
      dateRange: { earliest, latest },
    };
  }
);

/**
 * Filtered version for MANAGER role: verifies event membership before fetching.
 */
export async function getEventDetailedStatsForMember(
  eventId: string,
  producerId: string,
  userId: string
): Promise<EventDetailedStats | null> {
  const membership = await prisma.eventMember.findFirst({
    where: { eventId, userId, event: { producerId } },
  });

  if (!membership) return null;

  return getEventDetailedStats(eventId, producerId);
}

// ─── Event list for reports index ─────────────────────────────────────────────

/** Events of a producer; `null` = every producer (SUPERADMIN). */
export async function getEventListForReports(producerId: string | null) {
  return prisma.event.findMany({
    where: { ...(producerId ? { producerId } : {}), status: { not: "DELETED" } },
    select: {
      id: true,
      title: true,
      status: true,
      dates: true,
      venue: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getEventListForReportsForMember(
  producerId: string,
  userId: string
) {
  const memberEvents = await prisma.eventMember.findMany({
    where: { userId, event: { producerId } },
    select: { eventId: true },
  });

  const eventIds = memberEvents.map((m) => m.eventId);

  return prisma.event.findMany({
    where: { id: { in: eventIds }, status: { not: "DELETED" } },
    select: {
      id: true,
      title: true,
      status: true,
      dates: true,
      venue: true,
    },
    orderBy: { createdAt: "desc" },
  });
}
