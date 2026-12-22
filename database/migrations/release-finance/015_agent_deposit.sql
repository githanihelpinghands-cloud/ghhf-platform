DO $$ BEGIN
IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
RAISE EXCEPTION 'R7 rehearsal database required';
END IF;
END $$;

SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) OR EXISTS(SELECT 1 FROM feature_flags WHERE enabled) OR NOT EXISTS(SELECT 1 FROM financial_settings WHERE id=1 AND NOT internal_finance_enabled AND NOT live_finance_enabled) THEN RAISE EXCEPTION 'QA guard failed'; END IF;
 IF to_regclass('financial_reference_registry') IS NULL THEN RAISE EXCEPTION 'Migration 014 required'; END IF;
END $$;
ALTER TABLE financial_transactions ADD COLUMN deposit_id uuid REFERENCES agent_deposits(id);
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='financial_transactions'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%record_type%' LOOP
 EXECUTE format('ALTER TABLE financial_transactions DROP CONSTRAINT %I',c.conname); END LOOP;
END $$;
ALTER TABLE financial_transactions ADD CONSTRAINT finance_transaction_source CHECK (
 (record_type='COLLECTION' AND collection_id IS NOT NULL AND donation_id IS NULL AND deposit_id IS NULL) OR
 (record_type='DONATION' AND donation_id IS NOT NULL AND collection_id IS NULL AND deposit_id IS NULL) OR
 (record_type='AGENT_DEPOSIT' AND deposit_id IS NOT NULL AND collection_id IS NULL AND donation_id IS NULL));
CREATE UNIQUE INDEX finance_deposit_once ON financial_transactions(deposit_id) WHERE deposit_id IS NOT NULL;
ALTER TABLE agent_custody_records ADD COLUMN declared_by uuid REFERENCES users(id);
ALTER TABLE agent_deposits ADD COLUMN submitted_by uuid REFERENCES users(id), ADD COLUMN reconciled_by uuid REFERENCES users(id);
CREATE TABLE agent_account_config(id integer PRIMARY KEY CHECK(id=1),bank_id uuid NOT NULL REFERENCES financial_accounts(id),receivable_id uuid NOT NULL REFERENCES financial_accounts(id),CHECK(bank_id<>receivable_id));



CREATE FUNCTION qa_finance_actor_ok(a uuid,p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM users u WHERE u.id=a AND u.active AND (u.role_code='ADMIN' OR (u.role_code IN ('EMPLOYEE','SUB_ADMIN') AND EXISTS(SELECT 1 FROM user_permissions x WHERE x.user_id=u.id AND x.permission_code=p)))) $$;
CREATE FUNCTION qa_custody_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'DECLARED' OR NEW.declared_by IS NULL OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') OR NOT (qa_finance_actor_ok(NEW.declared_by,'finance.agent_funds.write') OR NEW.declared_by=NEW.agent_id) THEN RAISE EXCEPTION 'Invalid custody declaration'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_collections c JOIN financial_transactions t ON t.collection_id=c.id JOIN financial_journals j ON j.transaction_id=t.id JOIN financial_journal_lines l ON l.journal_id=j.id JOIN agent_account_config q ON q.receivable_id=l.account_id WHERE c.id=NEW.collection_id AND c.collector_id=NEW.agent_id AND c.status='APPROVED' AND c.payment_method='CASH' AND c.amount=NEW.amount AND t.status='POSTED' AND j.status='POSTED' AND l.side='DEBIT' AND l.amount=c.amount) THEN RAISE EXCEPTION 'Custody requires matching posted agent receivable'; END IF;
 PERFORM 1 FROM financial_collections WHERE id=NEW.collection_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM agent_custody_records WHERE collection_id=NEW.collection_id AND status<>'REJECTED') THEN RAISE EXCEPTION 'Duplicate custody'; END IF;
 ELSIF NEW.status='CONFIRMED' AND OLD.status='DECLARED' THEN
 IF NEW.declared_by IS NULL OR NEW.confirmed_by IS NULL OR NEW.confirmed_by IN (NEW.declared_by,NEW.agent_id) OR NOT qa_finance_actor_ok(NEW.confirmed_by,'finance.agent_funds.write') OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Independent custody confirmation required'; END IF;
 END IF; RETURN NEW; END $$;
CREATE TRIGGER qa_custody_guard BEFORE INSERT OR UPDATE ON agent_custody_records FOR EACH ROW EXECUTE FUNCTION qa_custody_guard();
CREATE FUNCTION qa_deposit_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'SUBMITTED' OR NOT qa_finance_actor_ok(NEW.submitted_by,'finance.agent_funds.write') THEN RAISE EXCEPTION 'Invalid deposit submitter'; END IF;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
 IF NEW.status='VERIFIED' THEN
 IF OLD.status<>'SUBMITTED' OR NEW.submitted_by IS NULL OR NEW.verified_by IS NULL OR NEW.verified_by=NEW.submitted_by OR NOT qa_finance_actor_ok(NEW.verified_by,'finance.reconciliation.verify') THEN RAISE EXCEPTION 'Independent deposit verifier required'; END IF;
 ELSIF NEW.status='RECONCILED' THEN
 IF OLD.status<>'VERIFIED' OR NEW.submitted_by IS NULL OR NEW.verified_by IS NULL OR NEW.reconciled_by IS NULL OR NEW.reconciled_by IN (NEW.submitted_by,NEW.verified_by) OR NOT qa_finance_actor_ok(NEW.reconciled_by,'finance.reconciliation.verify') THEN RAISE EXCEPTION 'Independent reconciler required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_transactions t JOIN financial_journals j ON j.transaction_id=t.id WHERE t.deposit_id=NEW.id AND t.status='POSTED' AND j.status='POSTED' AND t.amount=NEW.amount) OR (SELECT COALESCE(sum(amount),0) FROM agent_deposit_allocations WHERE deposit_id=NEW.id)<>NEW.amount THEN RAISE EXCEPTION 'Deposit journal or allocations missing'; END IF;
 END IF; END IF; RETURN NEW; END $$;
CREATE TRIGGER qa_deposit_guard BEFORE INSERT OR UPDATE ON agent_deposits FOR EACH ROW EXECUTE FUNCTION qa_deposit_guard();
