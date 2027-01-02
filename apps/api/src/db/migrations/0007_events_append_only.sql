CREATE FUNCTION reject_event_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'events is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER trg_events_reject_update
BEFORE UPDATE ON events
FOR EACH ROW EXECUTE FUNCTION reject_event_update();
