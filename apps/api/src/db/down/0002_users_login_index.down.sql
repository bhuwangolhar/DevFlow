-- Apply down files newest first, by hand.
BEGIN;
DROP INDEX IF EXISTS idx_users_login_lower;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
