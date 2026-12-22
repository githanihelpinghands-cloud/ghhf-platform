DO $$ BEGIN
IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) OR EXISTS(SELECT 1 FROM feature_flags WHERE enabled) OR NOT EXISTS(SELECT 1 FROM financial_settings WHERE id=1 AND NOT internal_finance_enabled AND NOT live_finance_enabled) THEN RAISE EXCEPTION 'Rehearsal only'; END IF;
END $$;
CREATE FUNCTION finance_allocation_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Deposit allocations are immutable'; END $$;
CREATE TRIGGER finance_allocation_immutable BEFORE UPDATE OR DELETE ON agent_deposit_allocations FOR EACH ROW EXECUTE FUNCTION finance_allocation_immutable();
