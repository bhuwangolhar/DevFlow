-- Apply down files newest first, by hand.
BEGIN;
DROP TABLE IF EXISTS pull_request_files, pull_requests;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
