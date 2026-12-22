ALTER TABLE public.financial_collections ADD COLUMN cash_custody_agent_id uuid REFERENCES public.agent_profiles(user_id);

CREATE OR REPLACE FUNCTION public.qa_custody_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'DECLARED' OR NEW.declared_by IS NULL OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') OR NOT (qa_finance_actor_ok(NEW.declared_by,'finance.agent_funds.write') OR NEW.declared_by=NEW.agent_id) THEN RAISE EXCEPTION 'Invalid custody declaration'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_collections c JOIN financial_transactions t ON t.collection_id=c.id JOIN financial_journals j ON j.transaction_id=t.id JOIN financial_journal_lines l ON l.journal_id=j.id JOIN agent_account_config q ON q.receivable_id=l.account_id WHERE c.id=NEW.collection_id AND coalesce(c.cash_custody_agent_id,c.collector_id)=NEW.agent_id AND c.status='APPROVED' AND c.payment_method='CASH' AND c.amount=NEW.amount AND t.status='POSTED' AND j.status='POSTED' AND l.side='DEBIT' AND l.amount=c.amount) THEN RAISE EXCEPTION 'Custody requires matching posted agent receivable'; END IF;
 PERFORM 1 FROM financial_collections WHERE id=NEW.collection_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM agent_custody_records WHERE collection_id=NEW.collection_id AND status<>'REJECTED') THEN RAISE EXCEPTION 'Duplicate custody'; END IF;
 ELSIF NEW.status='CONFIRMED' AND OLD.status='DECLARED' THEN
 IF NEW.declared_by IS NULL OR NEW.confirmed_by IS NULL OR (NEW.confirmed_by=NEW.agent_id OR (NEW.confirmed_by=NEW.declared_by AND NOT public.active_finance_admin(NEW.confirmed_by))) OR NOT qa_finance_actor_ok(NEW.confirmed_by,'finance.agent_funds.write') OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Independent custody confirmation required'; END IF;
 END IF; RETURN NEW; END $$;
