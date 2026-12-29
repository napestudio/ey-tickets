-- ProducerConfiguration limits: 0 or NULL means "no limit" (2026-12-30).
-- The limits are now enforced (maxInvitesPerEvent on invitations,
-- maxValidatorsPerEvent on active validator tokens). They were never enforced
-- before, so the old defaults (1 validator, 0 invitations) were never relied
-- on: reset them to 0 (= no limit) so nobody gets blocked by the deploy. The
-- superadmin sets a number > 0 to apply a limit.
ALTER TABLE "producer_configurations" ALTER COLUMN "maxValidatorsPerEvent" SET DEFAULT 0;

UPDATE "producer_configurations"
SET "maxValidatorsPerEvent" = 0
WHERE "maxValidatorsPerEvent" IS NULL OR "maxValidatorsPerEvent" = 1;

UPDATE "producer_configurations"
SET "maxInvitesPerEvent" = 0
WHERE "maxInvitesPerEvent" IS NULL;
