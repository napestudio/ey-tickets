-- Remove the legacy MercadoPago "manual Access Token" mode (2026-12-29).
-- From now on producers can only charge with an account linked by OAuth
-- (MercadoPagoAccount). See CHANGELOG.md -> "Pasos de deploy".

-- 1. New flag: producers that lose their MercadoPago methods see a
--    "vinculá tu MercadoPago" banner until they link an account.
ALTER TABLE "producers" ADD COLUMN "mercadoPagoRelinkRequired" BOOLEAN NOT NULL DEFAULT false;

-- 2. Flag the producers that have DIGITAL methods without a linked account
--    (i.e. legacy manual-token methods; in production that is all of them).
UPDATE "producers" p
SET "mercadoPagoRelinkRequired" = true
WHERE EXISTS (
  SELECT 1
  FROM "payment_methods" pm
  WHERE pm."producerId" = p."id"
    AND pm."type" = 'DIGITAL'
    AND NOT EXISTS (
      SELECT 1 FROM "mercadopago_accounts" a WHERE a."paymentMethodId" = pm."id"
    )
);

-- 3. Delete those methods. event_payments rows cascade; orders keep their
--    history with paymentMethodId set to NULL (ON DELETE SET NULL).
DELETE FROM "payment_methods" pm
WHERE pm."type" = 'DIGITAL'
  AND NOT EXISTS (
    SELECT 1 FROM "mercadopago_accounts" a WHERE a."paymentMethodId" = pm."id"
  );

-- 4. Drop the plaintext token column.
ALTER TABLE "payment_methods" DROP COLUMN "apiKey";
