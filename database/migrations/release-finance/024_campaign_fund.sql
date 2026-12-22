DO $$ BEGIN IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN RAISE EXCEPTION 'Wrong database'; END IF; END $$;
ALTER TABLE donation_campaigns ADD COLUMN fund_classification text CHECK (fund_classification IN ('RESTRICTED','UNRESTRICTED'));
CREATE FUNCTION finance_campaign_classification_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF TG_OP='INSERT' THEN IF NEW.fund_classification IS NULL THEN RAISE EXCEPTION 'Campaign classification required'; END IF;
ELSIF OLD.fund_classification IS DISTINCT FROM NEW.fund_classification THEN RAISE EXCEPTION 'Campaign classification immutable'; END IF;
RETURN NEW; END $$;
CREATE TRIGGER finance_campaign_classification_guard BEFORE INSERT OR UPDATE OF fund_classification ON donation_campaigns FOR EACH ROW EXECUTE FUNCTION finance_campaign_classification_guard();
