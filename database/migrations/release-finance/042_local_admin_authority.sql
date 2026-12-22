CREATE FUNCTION public.active_finance_admin(actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
  SELECT EXISTS(SELECT FROM public.users u WHERE u.id=actor AND u.active AND u.role_code='ADMIN')
$f$;

CREATE OR REPLACE FUNCTION public.qa_custody_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'DECLARED' OR NEW.declared_by IS NULL OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') OR NOT (qa_finance_actor_ok(NEW.declared_by,'finance.agent_funds.write') OR NEW.declared_by=NEW.agent_id) THEN RAISE EXCEPTION 'Invalid custody declaration'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_collections c JOIN financial_transactions t ON t.collection_id=c.id JOIN financial_journals j ON j.transaction_id=t.id JOIN financial_journal_lines l ON l.journal_id=j.id JOIN agent_account_config q ON q.receivable_id=l.account_id WHERE c.id=NEW.collection_id AND c.collector_id=NEW.agent_id AND c.status='APPROVED' AND c.payment_method='CASH' AND c.amount=NEW.amount AND t.status='POSTED' AND j.status='POSTED' AND l.side='DEBIT' AND l.amount=c.amount) THEN RAISE EXCEPTION 'Custody requires matching posted agent receivable'; END IF;
 PERFORM 1 FROM financial_collections WHERE id=NEW.collection_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM agent_custody_records WHERE collection_id=NEW.collection_id AND status<>'REJECTED') THEN RAISE EXCEPTION 'Duplicate custody'; END IF;
 ELSIF NEW.status='CONFIRMED' AND OLD.status='DECLARED' THEN
 IF NEW.declared_by IS NULL OR NEW.confirmed_by IS NULL OR (NEW.confirmed_by=NEW.agent_id OR (NEW.confirmed_by=NEW.declared_by AND NOT public.active_finance_admin(NEW.confirmed_by))) OR NOT qa_finance_actor_ok(NEW.confirmed_by,'finance.agent_funds.write') OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Independent custody confirmation required'; END IF;
 END IF; RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.qa_deposit_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'SUBMITTED' OR NOT qa_finance_actor_ok(NEW.submitted_by,'finance.agent_funds.write') THEN RAISE EXCEPTION 'Invalid deposit submitter'; END IF;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
 IF NEW.status='VERIFIED' THEN
 IF OLD.status<>'SUBMITTED' OR NEW.submitted_by IS NULL OR NEW.verified_by IS NULL OR (NEW.verified_by=NEW.submitted_by AND NOT public.active_finance_admin(NEW.verified_by)) OR NOT qa_finance_actor_ok(NEW.verified_by,'finance.reconciliation.verify') THEN RAISE EXCEPTION 'Independent deposit verifier required'; END IF;
 ELSIF NEW.status='RECONCILED' THEN
 IF OLD.status<>'VERIFIED' OR NEW.submitted_by IS NULL OR NEW.verified_by IS NULL OR NEW.reconciled_by IS NULL OR (NEW.reconciled_by IN (NEW.submitted_by,NEW.verified_by) AND NOT public.active_finance_admin(NEW.reconciled_by)) OR NOT qa_finance_actor_ok(NEW.reconciled_by,'finance.reconciliation.verify') THEN RAISE EXCEPTION 'Independent reconciler required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_transactions t JOIN financial_journals j ON j.transaction_id=t.id WHERE t.deposit_id=NEW.id AND t.status='POSTED' AND j.status='POSTED' AND t.amount=NEW.amount) OR (SELECT COALESCE(sum(amount),0) FROM agent_deposit_allocations WHERE deposit_id=NEW.id)<>NEW.amount THEN RAISE EXCEPTION 'Deposit journal or allocations missing'; END IF;
 END IF; END IF; RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION public.finance_allocation_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d agent_deposits%ROWTYPE; c agent_custody_records%ROWTYPE;
BEGIN
 SELECT * INTO STRICT d FROM agent_deposits WHERE id=NEW.deposit_id FOR UPDATE;
 SELECT * INTO STRICT c FROM agent_custody_records WHERE id=NEW.custody_id FOR UPDATE;
 IF d.status <> 'VERIFIED' OR c.status <> 'CONFIRMED' OR d.agent_id<>c.agent_id OR c.declared_by IS NULL OR d.submitted_by IS NULL OR d.verified_by IS NULL OR (NEW.created_by IN (d.submitted_by,d.verified_by) AND NOT public.active_finance_admin(NEW.created_by)) OR NOT qa_finance_actor_ok(NEW.created_by,'finance.reconciliation.verify') OR NOT EXISTS(SELECT 1 FROM users WHERE id=d.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Invalid allocation actor or custody'; END IF;
 IF NEW.amount<=0 OR NEW.amount+(SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE deposit_id=d.id)>d.amount OR NEW.amount+(SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE custody_id=c.id)>c.amount THEN RAISE EXCEPTION 'Allocation exceeds available amount'; END IF;
 RETURN NEW;
END $$;
