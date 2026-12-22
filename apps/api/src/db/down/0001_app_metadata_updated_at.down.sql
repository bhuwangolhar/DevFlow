-- Apply down files newest first, by hand.
BEGIN;
DROP TRIGGER IF EXISTS trg_app_metadata_set_updated_at ON app_metadata;
DROP FUNCTION IF EXISTS set_updated_at();
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;