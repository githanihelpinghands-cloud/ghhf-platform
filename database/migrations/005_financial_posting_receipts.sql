BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;
    IF to_regclass('public.financial_settings') IS NULL THEN
        RAISE EXCEPTION 'MASTER08 financial prerequisite missing';
    END IF;
END
$guard$;

CREATE TABLE IF NOT EXISTS financial_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (
        account_type IN ('CASH','BANK','AGENT_RECEIVABLE','DONATION_INCOME',
                         'COLLECTION_CLEARING','OTHER')
    ),
    active BOOLEAN NOT NULL DEFAULT FALSE,
    opening_balance NUMERIC(18,2) NOT NULL DEFAULT 0,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_payment_methods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    manual_only BOOLEAN NOT NULL DEFAULT TRUE,
    active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_identifier TEXT NOT NULL UNIQUE,
    record_type TEXT NOT NULL CHECK (record_type IN ('COLLECTION','DONATION')),
    collection_id UUID REFERENCES financial_collections(id),
    donation_id UUID REFERENCES financial_donations(id),
    amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','POSTED','REVERSED','REJECTED')),
    posting_actor UUID REFERENCES users(id),
    posted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (record_type='COLLECTION' AND collection_id IS NOT NULL AND donation_id IS NULL)
        OR
        (record_type='DONATION' AND donation_id IS NOT NULL AND collection_id IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS collection_records (
    id UUID PRIMARY KEY REFERENCES financial_collections(id)
);

CREATE TABLE IF NOT EXISTS donation_records (
    id UUID PRIMARY KEY REFERENCES financial_donations(id)
);

CREATE TABLE IF NOT EXISTS payment_evidence (
    id UUID PRIMARY KEY REFERENCES financial_evidence(id)
);

CREATE TABLE IF NOT EXISTS financial_review_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_type TEXT NOT NULL CHECK (record_type IN ('COLLECTION','DONATION')),
    record_id UUID NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('SUBMIT','VERIFY','APPROVE','REJECT','REVERSE')),
    actor_id UUID NOT NULL REFERENCES users(id),
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_journals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_identifier TEXT NOT NULL UNIQUE,
    transaction_id UUID NOT NULL REFERENCES financial_transactions(id),
    posting_date DATE NOT NULL,
    accounting_classification TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT','POSTED','REVERSED')),
    posting_actor UUID NOT NULL REFERENCES users(id),
    posted_at TIMESTAMPTZ,
    reversal_of UUID REFERENCES financial_journals(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (reversal_of IS NULL OR status='REVERSED')
);

CREATE TABLE IF NOT EXISTS financial_journal_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id UUID NOT NULL REFERENCES financial_journals(id),
    account_id UUID NOT NULL REFERENCES financial_accounts(id),
    side TEXT NOT NULL CHECK (side IN ('DEBIT','CREDIT')),
    amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    line_memo TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_number TEXT NOT NULL UNIQUE,
    transaction_id UUID NOT NULL UNIQUE REFERENCES financial_transactions(id),
    recipient_name TEXT NOT NULL,
    amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    payment_method TEXT,
    transaction_date DATE NOT NULL,
    approval_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_custody_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agent_profiles(user_id),
    collection_id UUID REFERENCES financial_collections(id),
    amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'DECLARED'
        CHECK (status IN ('DECLARED','CONFIRMED','DEPOSITED','RECONCILED','REJECTED')),
    confirmed_by UUID REFERENCES users(id),
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_deposits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agent_profiles(user_id),
    amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
    payment_method TEXT NOT NULL,
    reference_number TEXT,
    status TEXT NOT NULL DEFAULT 'SUBMITTED'
        CHECK (status IN ('SUBMITTED','VERIFIED','RECONCILED','REJECTED')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verified_by UUID REFERENCES users(id),
    reconciled_at TIMESTAMPTZ,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_reconciliations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reconciliation_type TEXT NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT','PREPARED','VERIFIED','COMPLETE')),
    prepared_by UUID NOT NULL REFERENCES users(id),
    verified_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (period_end >= period_start)
);

CREATE TABLE IF NOT EXISTS financial_reconciliation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reconciliation_id UUID NOT NULL REFERENCES financial_reconciliations(id),
    transaction_id UUID REFERENCES financial_transactions(id),
    expected_amount NUMERIC(18,2) NOT NULL,
    actual_amount NUMERIC(18,2) NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('MATCHED','VARIANCE','RESOLVED')),
    reason TEXT
);

CREATE INDEX IF NOT EXISTS financial_transactions_status_idx
    ON financial_transactions(status, posted_at);
CREATE INDEX IF NOT EXISTS financial_journals_status_idx
    ON financial_journals(status, posting_date);
CREATE INDEX IF NOT EXISTS financial_journal_lines_account_idx
    ON financial_journal_lines(account_id, journal_id);
CREATE INDEX IF NOT EXISTS financial_receipts_number_idx
    ON financial_receipts(receipt_number);
CREATE INDEX IF NOT EXISTS agent_custody_agent_status_idx
    ON agent_custody_records(agent_id, status);
CREATE INDEX IF NOT EXISTS agent_deposit_agent_status_idx
    ON agent_deposits(agent_id, status);

CREATE OR REPLACE FUNCTION financial_guard_posted_journal()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    debit_total NUMERIC(18,2);
    credit_total NUMERIC(18,2);
BEGIN
    IF NEW.status <> 'POSTED' THEN RETURN NEW; END IF;
    SELECT COALESCE(sum(amount),0) INTO debit_total
    FROM financial_journal_lines WHERE journal_id=NEW.id AND side='DEBIT';
    SELECT COALESCE(sum(amount),0) INTO credit_total
    FROM financial_journal_lines WHERE journal_id=NEW.id AND side='CREDIT';
    IF debit_total <= 0 OR debit_total <> credit_total THEN
        RAISE EXCEPTION 'Posted journals must have positive balanced debit and credit totals';
    END IF;
    IF debit_total <> credit_total THEN
        RAISE EXCEPTION 'Unbalanced financial journal';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS financial_posted_journal_guard ON financial_journals;
CREATE TRIGGER financial_posted_journal_guard
BEFORE UPDATE OF status ON financial_journals
FOR EACH ROW EXECUTE FUNCTION financial_guard_posted_journal();

COMMIT;
