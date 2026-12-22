BEGIN;

SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';

DO $guard$
BEGIN
    IF current_database() NOT IN ('ghhf_v2','ghhf_finance_qa') THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;
    IF to_regclass('public.agent_deposits') IS NULL
       OR to_regclass('public.agent_custody_records') IS NULL
       OR to_regclass('public.financial_journals') IS NULL THEN
        RAISE EXCEPTION 'R6/R7 financial prerequisite missing';
    END IF;
END
$guard$;

CREATE TABLE IF NOT EXISTS agent_deposit_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deposit_id UUID NOT NULL REFERENCES agent_deposits(id),
    custody_id UUID NOT NULL REFERENCES agent_custody_records(id),
    amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(deposit_id,custody_id)
);

CREATE INDEX IF NOT EXISTS agent_deposit_allocations_deposit_idx
    ON agent_deposit_allocations(deposit_id);
CREATE INDEX IF NOT EXISTS agent_deposit_allocations_custody_idx
    ON agent_deposit_allocations(custody_id);

CREATE OR REPLACE FUNCTION prevent_posted_journal_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status='POSTED' AND ROW(NEW.*) IS DISTINCT FROM ROW(OLD.*) THEN
        RAISE EXCEPTION 'Posted financial journals are immutable';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS financial_posted_journal_immutable ON financial_journals;
CREATE TRIGGER financial_posted_journal_immutable
BEFORE UPDATE ON financial_journals
FOR EACH ROW EXECUTE FUNCTION prevent_posted_journal_mutation();

CREATE OR REPLACE FUNCTION prevent_posted_journal_line_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM financial_journals j
        WHERE j.id=COALESCE(OLD.journal_id,NEW.journal_id)
          AND j.status='POSTED'
    ) THEN
        RAISE EXCEPTION 'Posted financial journal lines are immutable';
    END IF;
    RETURN COALESCE(NEW,OLD);
END;
$$;

DROP TRIGGER IF EXISTS financial_posted_journal_line_immutable ON financial_journal_lines;
CREATE TRIGGER financial_posted_journal_line_immutable
BEFORE UPDATE OR DELETE ON financial_journal_lines
FOR EACH ROW EXECUTE FUNCTION prevent_posted_journal_line_mutation();

COMMIT;
