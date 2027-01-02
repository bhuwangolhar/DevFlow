CREATE TRIGGER trg_webhook_subscriptions_set_updated_at
BEFORE UPDATE ON webhook_subscriptions
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
