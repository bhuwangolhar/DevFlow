CREATE TRIGGER trg_check_runs_set_updated_at
BEFORE UPDATE ON check_runs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
