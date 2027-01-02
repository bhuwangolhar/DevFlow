-- Apply down files newest first, by hand.
BEGIN;
DELETE FROM jobs WHERE type = 'issue.embed';
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
