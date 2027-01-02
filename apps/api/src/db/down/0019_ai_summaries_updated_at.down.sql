-- Apply down files newest first, by hand.
BEGIN;
DROP TRIGGER IF EXISTS trg_ai_summaries_set_updated_at ON ai_summaries;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
