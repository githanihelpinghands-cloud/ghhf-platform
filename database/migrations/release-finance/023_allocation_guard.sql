DO $$ BEGIN IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN RAISE EXCEPTION 'Wrong QA database'; END IF; END $$;
CREATE FUNCTION public.finance_allocation_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d agent_deposits%ROWTYPE; c agent_custody_records%ROWTYPE;
BEGIN
 SELECT * INTO STRICT d FROM agent_deposits WHERE id=NEW.deposit_id FOR UPDATE;
 SELECT * INTO STRICT c FROM agent_custody_records WHERE id=NEW.custody_id FOR UPDATE;
 IF d.status <> 'VERIFIED' OR c.status <> 'CONFIRMED' OR d.agent_id<>c.agent_id OR c.declared_by IS NULL OR d.submitted_by IS NULL OR d.verified_by IS NULL OR NEW.created_by IN (d.submitted_by,d.verified_by) OR NOT qa_finance_actor_ok(NEW.created_by,'finance.reconciliation.verify') OR NOT EXISTS(SELECT 1 FROM users WHERE id=d.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Invalid allocation actor or custody'; END IF;
 IF NEW.amount<=0 OR NEW.amount+(SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE deposit_id=d.id)>d.amount OR NEW.amount+(SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE custody_id=c.id)>c.amount THEN RAISE EXCEPTION 'Allocation exceeds available amount'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_allocation_insert_guard BEFORE INSERT ON agent_deposit_allocations FOR EACH ROW EXECUTE FUNCTION finance_allocation_insert_guard();
CREATE FUNCTION public.finance_allocation_commit_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM agent_deposits d JOIN financial_transactions t ON t.deposit_id=d.id JOIN financial_journals j ON j.transaction_id=t.id WHERE d.id=NEW.deposit_id AND d.status='RECONCILED' AND d.reconciled_by=NEW.created_by AND t.status='POSTED' AND j.status='POSTED' AND t.amount=d.amount AND d.amount=(SELECT sum(amount) FROM agent_deposit_allocations WHERE deposit_id=d.id)) THEN RAISE EXCEPTION 'Allocation requires completed matching reconciliation'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER finance_allocation_commit_guard AFTER INSERT ON agent_deposit_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_allocation_commit_guard();
