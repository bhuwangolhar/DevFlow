BEGIN;
DROP TABLE IF EXISTS app_metadata;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;