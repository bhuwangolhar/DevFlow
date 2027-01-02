-- Apply down files newest first, by hand.
BEGIN;
ALTER TABLE webhook_deliveries DROP COLUMN IF EXISTS retries_from;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
