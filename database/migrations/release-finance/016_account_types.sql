DO $$ BEGIN
IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
RAISE EXCEPTION 'R7 rehearsal database required';
END IF;
END $$;

SET LOCAL lock_timeout='5s';
DO $$ BEGIN IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) OR EXISTS(SELECT 1 FROM feature_flags WHERE enabled) THEN RAISE EXCEPTION 'QA guard failed'; END IF; END $$;
ALTER TABLE financial_accounts DROP CONSTRAINT financial_accounts_account_type_check;
ALTER TABLE financial_accounts ADD CONSTRAINT financial_accounts_account_type_check CHECK(account_type IN ('CASH','BANK','AGENT_RECEIVABLE','DONATION_INCOME','COLLECTION_CLEARING','OTHER','CHEQUE_CLEARING','LIABILITY','FUND_BALANCE','COLLECTION_INCOME','EXPENSE'));


