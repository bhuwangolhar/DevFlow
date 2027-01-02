-- Apply down files newest first, by hand.
BEGIN;
DROP TABLE IF EXISTS issue_embeddings;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
