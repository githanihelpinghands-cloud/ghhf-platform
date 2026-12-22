DO $$ BEGIN
IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
RAISE EXCEPTION 'R7 rehearsal database required';
END IF;
END $$;

SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $$ BEGIN
 IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN RAISE EXCEPTION 'QA only'; END IF;
 IF EXISTS(SELECT 1 FROM feature_flags WHERE enabled) THEN RAISE EXCEPTION 'Feature lock mismatch'; END IF;
END $$;
LOCK TABLE financial_collections, financial_donations, agent_deposits IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE financial_reference_registry (
 namespace text NOT NULL CHECK(namespace IN ('financial-payment','agent-deposit')),
 method text NOT NULL,
 reference text NOT NULL,
 source_table text NOT NULL CHECK(source_table IN ('financial_collections','financial_donations','agent_deposits')),
 source_id uuid NOT NULL,
 PRIMARY KEY(namespace,method,reference),
 UNIQUE(source_table,source_id)
);
INSERT INTO financial_reference_registry
SELECT 'financial-payment',upper(payment_method),upper(btrim(payment_reference)),'financial_collections',id FROM financial_collections WHERE nullif(btrim(payment_reference),'') IS NOT NULL
UNION ALL SELECT 'financial-payment',upper(payment_method),upper(btrim(payment_reference)),'financial_donations',id FROM financial_donations WHERE nullif(btrim(payment_reference),'') IS NOT NULL
UNION ALL SELECT 'agent-deposit',upper(payment_method),upper(btrim(reference_number)),'agent_deposits',id FROM agent_deposits WHERE nullif(btrim(reference_number),'') IS NOT NULL;
CREATE FUNCTION sync_financial_reference_registry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE ns text; ref text; meth text;
BEGIN
 ns := CASE WHEN TG_TABLE_NAME='agent_deposits' THEN 'agent-deposit' ELSE 'financial-payment' END;
 IF TG_OP='DELETE' THEN
   DELETE FROM financial_reference_registry WHERE source_table=TG_TABLE_NAME AND source_id=OLD.id;
   RETURN OLD;
 END IF;
 ref := upper(btrim(CASE WHEN ns='agent-deposit' THEN to_jsonb(NEW)->>'reference_number' ELSE to_jsonb(NEW)->>'payment_reference' END));
 meth := upper(NEW.payment_method);
 IF TG_OP='UPDATE' THEN
   IF NEW.id<>OLD.id THEN RAISE EXCEPTION 'Financial identity cannot change'; END IF;
   DELETE FROM financial_reference_registry WHERE source_table=TG_TABLE_NAME AND source_id=OLD.id AND (method IS DISTINCT FROM meth OR reference IS DISTINCT FROM ref);
 END IF;
 IF nullif(ref,'') IS NOT NULL THEN
   INSERT INTO financial_reference_registry VALUES(ns,meth,ref,TG_TABLE_NAME,NEW.id)
   ON CONFLICT(source_table,source_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER financial_collection_reference_registry AFTER INSERT OR UPDATE OR DELETE ON financial_collections FOR EACH ROW EXECUTE FUNCTION sync_financial_reference_registry();
CREATE TRIGGER financial_donation_reference_registry AFTER INSERT OR UPDATE OR DELETE ON financial_donations FOR EACH ROW EXECUTE FUNCTION sync_financial_reference_registry();
CREATE TRIGGER agent_deposit_reference_registry AFTER INSERT OR UPDATE OR DELETE ON agent_deposits FOR EACH ROW EXECUTE FUNCTION sync_financial_reference_registry();
