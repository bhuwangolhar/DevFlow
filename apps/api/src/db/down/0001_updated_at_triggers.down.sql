-- Apply down files newest first, by hand.
BEGIN;
DROP TRIGGER IF EXISTS trg_projects_set_updated_at ON projects;
DROP TRIGGER IF EXISTS trg_users_set_updated_at ON users;
DROP FUNCTION IF EXISTS set_updated_at();
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
