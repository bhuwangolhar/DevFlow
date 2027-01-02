-- Apply down files newest first, by hand.
BEGIN;
DROP TRIGGER IF EXISTS trg_events_reject_update ON events;
DROP FUNCTION IF EXISTS reject_event_update();
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
