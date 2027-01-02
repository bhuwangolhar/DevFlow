CREATE TRIGGER trg_ai_summaries_set_updated_at
BEFORE UPDATE ON ai_summaries
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
