-- Apply down files newest first, by hand.
BEGIN;
DROP EXTENSION IF EXISTS vector;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
