-- Run in PRODUCTION before `pnpm db:deploy` of migration
-- 20261229175406_add_dashboard_hot_path_indexes (see skill `prisma-migrations`).
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/manual/20261229175406_add_dashboard_hot_path_indexes.concurrently.sql
--
-- * DIRECT_URL = Neon host WITHOUT "-pooler".
-- * Never run with -1 / --single-transaction: CONCURRENTLY cannot run inside a
--   transaction. In the Neon SQL editor, run one statement at a time.
-- * CONCURRENTLY builds the index without blocking inserts/updates (ticket
--   purchases keep working). Prefer a low-traffic window anyway.
-- * Names and columns must match the migration exactly (Prisma compares them).

CREATE INDEX CONCURRENTLY IF NOT EXISTS "discount_codes_eventId_idx" ON "discount_codes"("eventId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "orders_eventId_status_isInvitation_idx" ON "orders"("eventId", "status", "isInvitation");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "orders_ticketTypeId_status_idx" ON "orders"("ticketTypeId", "status");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ticket_orders_eventId_createdAt_idx" ON "ticket_orders"("eventId", "createdAt");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ticket_orders_orderId_idx" ON "ticket_orders"("orderId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ticket_orders_validatedBy_idx" ON "ticket_orders"("validatedBy");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ticket_types_eventId_idx" ON "ticket_types"("eventId");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "validator_tokens_eventId_idx" ON "validator_tokens"("eventId");

-- A failed CONCURRENTLY build leaves an INVALID index that IF NOT EXISTS would
-- silently skip. This must return 0 rows; otherwise DROP INDEX CONCURRENTLY
-- "<name>"; and run the corresponding CREATE again.
SELECT c.relname AS invalid_index
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
WHERE NOT i.indisvalid;
