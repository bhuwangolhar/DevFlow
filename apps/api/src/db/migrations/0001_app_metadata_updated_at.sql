CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER trg_app_metadata_set_updated_at
BEFORE UPDATE ON app_metadata
FOR EACH ROW EXECUTE FUNCTION set_updated_at();