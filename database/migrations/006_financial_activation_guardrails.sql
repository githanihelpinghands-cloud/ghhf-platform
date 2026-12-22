BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;
    IF to_regclass('public.financial_accounts') IS NULL
       OR to_regclass('public.financial_transactions') IS NULL
       OR to_regclass('public.financial_journals') IS NULL THEN
        RAISE EXCEPTION 'MASTER08/09 prerequisite missing';
    END IF;
END
$guard$;

ALTER TABLE financial_settings
    ADD COLUMN IF NOT EXISTS internal_finance_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS receipt_prefix TEXT NOT NULL DEFAULT 'GHHF';

CREATE TABLE IF NOT EXISTS financial_account_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_type TEXT NOT NULL CHECK (record_type IN ('COLLECTION','DONATION')),
    category TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    debit_account_id UUID NOT NULL REFERENCES financial_accounts(id),
    credit_account_id UUID NOT NULL REFERENCES financial_accounts(id),
    active BOOLEAN NOT NULL DEFAULT FALSE,
    configured_by UUID REFERENCES users(id),
    configured_at TIMESTAMPTZ,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(record_type,category,payment_method),
    CHECK (debit_account_id <> credit_account_id)
);

INSERT INTO financial_payment_methods(code,name,manual_only,active) VALUES
('CASH','Cash',TRUE,FALSE),
('BANK_TRANSFER','Bank transfer',TRUE,FALSE),
('UPI_RECORDED','UPI recorded manually',TRUE,FALSE),
('CHEQUE','Cheque',TRUE,FALSE)
ON CONFLICT(code) DO UPDATE SET
    name=EXCLUDED.name,
    manual_only=TRUE,
    active=FALSE;

INSERT INTO permissions(code,description) VALUES
('finance.transactions.read','Read financial transactions'),
('finance.evidence.submit','Submit payment evidence'),
('finance.transactions.verify','Verify financial transactions'),
('finance.transactions.approve','Independently approve financial transactions'),
('finance.ledger.read','Read the financial ledger'),
('finance.receipts.read','Read and print authorized financial receipts'),
('finance.reconciliation.read','Read financial reconciliations'),
('finance.reconciliation.prepare','Prepare financial reconciliations'),
('finance.reconciliation.verify','Independently verify financial reconciliations')
ON CONFLICT(code) DO UPDATE SET description=EXCLUDED.description;

CREATE INDEX IF NOT EXISTS financial_account_mappings_lookup_idx
    ON financial_account_mappings(record_type,category,payment_method,active);

CREATE OR REPLACE VIEW financial_trial_balance AS
SELECT a.id AS account_id,a.code,a.name,a.account_type,
       COALESCE(sum(CASE WHEN l.side='DEBIT' THEN l.amount ELSE 0 END),0) AS debit_total,
       COALESCE(sum(CASE WHEN l.side='CREDIT' THEN l.amount ELSE 0 END),0) AS credit_total,
       COALESCE(sum(CASE WHEN l.side='DEBIT' THEN l.amount ELSE -l.amount END),0) AS debit_minus_credit
FROM financial_accounts a
LEFT JOIN financial_journal_lines l ON l.account_id=a.id
LEFT JOIN financial_journals j ON j.id=l.journal_id AND j.status='POSTED'
GROUP BY a.id,a.code,a.name,a.account_type;

COMMIT;
