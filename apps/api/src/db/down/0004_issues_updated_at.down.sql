-- Apply down files newest first, by hand.
BEGIN;
DROP TRIGGER IF EXISTS trg_issues_set_updated_at ON issues;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
