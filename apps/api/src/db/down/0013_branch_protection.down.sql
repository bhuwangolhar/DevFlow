-- Apply down files newest first, by hand.
BEGIN;
DROP TABLE IF EXISTS branch_protection_rules;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
