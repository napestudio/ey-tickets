-- Hash of the buyer IP on public checkouts, to cap open checkouts per client
-- and event (lib/api/checkout-limits.ts). Nullable column with no default:
-- metadata-only change in Postgres, no table rewrite and no long lock on
-- orders. No index: the count filters by eventId + status first, which the
-- existing orders_eventId_status_isInvitation_idx already covers.

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "checkoutClientHash" TEXT;

