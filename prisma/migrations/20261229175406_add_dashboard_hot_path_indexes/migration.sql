-- Indexes for the producer dashboard hot paths (stock widget, event pages,
-- sales list, reports, validators).
--
-- IF NOT EXISTS on purpose: in production these indexes are created BEFORE
-- `migrate deploy` with prisma/manual/20261229175406_add_dashboard_hot_path_indexes.concurrently.sql
-- (CREATE INDEX CONCURRENTLY does not block writes, but cannot run inside the
-- single script Prisma sends). Here they no-op in production and create
-- normally on fresh/dev databases. See skill `prisma-migrations`.

-- CreateIndex
CREATE INDEX IF NOT EXISTS "discount_codes_eventId_idx" ON "discount_codes"("eventId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "orders_eventId_status_isInvitation_idx" ON "orders"("eventId", "status", "isInvitation");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "orders_ticketTypeId_status_idx" ON "orders"("ticketTypeId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ticket_orders_eventId_createdAt_idx" ON "ticket_orders"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ticket_orders_orderId_idx" ON "ticket_orders"("orderId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ticket_orders_validatedBy_idx" ON "ticket_orders"("validatedBy");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ticket_types_eventId_idx" ON "ticket_types"("eventId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "validator_tokens_eventId_idx" ON "validator_tokens"("eventId");
