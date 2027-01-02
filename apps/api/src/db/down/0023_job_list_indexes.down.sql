-- Apply down files newest first, by hand.
BEGIN;
DROP INDEX IF EXISTS idx_jobs_created_at_id;
DROP INDEX IF EXISTS idx_jobs_status_created_at_id;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
