BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF to_regclass('public.users') IS NULL
       OR to_regclass('public.user_permissions') IS NULL
       OR to_regclass('public.audit_logs') IS NULL
       OR to_regclass('public.agent_profiles') IS NULL THEN
        RAISE EXCEPTION 'Identity and agent migrations must be applied first';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM feature_flags WHERE code = 'LIVE_FINANCE'
    ) THEN
        RAISE EXCEPTION 'LIVE_FINANCE feature flag is missing';
    END IF;
END
$guard$;

CREATE TABLE financial_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    currency CHAR(3) NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    collection_limit NUMERIC(14,2) NOT NULL DEFAULT 100000.00
        CHECK (collection_limit > 0),
    donation_limit NUMERIC(14,2) NOT NULL DEFAULT 1000000.00
        CHECK (donation_limit > 0),
    live_finance_enabled BOOLEAN NOT NULL DEFAULT FALSE
        CHECK (live_finance_enabled = FALSE),
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO financial_settings(id, live_finance_enabled)
VALUES (1, FALSE)
ON CONFLICT (id) DO UPDATE
SET live_finance_enabled = FALSE;

UPDATE feature_flags
SET enabled = FALSE
WHERE code = 'LIVE_FINANCE';

CREATE TABLE financial_collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(64) NOT NULL UNIQUE,
    collector_id UUID NOT NULL REFERENCES users(id),
    payer_id UUID REFERENCES users(id),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    category VARCHAR(80) NOT NULL,
    payment_method VARCHAR(40),
    collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    description TEXT,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','VERIFIED','APPROVED','REJECTED','CANCELLED')),
    created_by UUID NOT NULL REFERENCES users(id),
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    rejected_by UUID REFERENCES users(id),
    rejected_at TIMESTAMPTZ,
    review_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (payer_id IS NULL OR payer_id <> collector_id),
    CHECK (status NOT IN ('VERIFIED','APPROVED') OR verified_at IS NOT NULL),
    CHECK (status <> 'APPROVED' OR approved_at IS NOT NULL),
    CHECK (status <> 'REJECTED' OR rejected_at IS NOT NULL)
);

CREATE TABLE financial_donations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference VARCHAR(64) NOT NULL UNIQUE,
    donor_user_id UUID REFERENCES users(id),
    donor_name VARCHAR(150),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    purpose VARCHAR(160) NOT NULL,
    payment_method VARCHAR(40),
    payment_reference VARCHAR(120),
    donated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','VERIFIED','APPROVED','REJECTED','CANCELLED')),
    created_by UUID NOT NULL REFERENCES users(id),
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    rejected_by UUID REFERENCES users(id),
    rejected_at TIMESTAMPTZ,
    review_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (donor_user_id IS NOT NULL OR donor_name IS NOT NULL),
    CHECK (status NOT IN ('VERIFIED','APPROVED') OR verified_at IS NOT NULL),
    CHECK (status <> 'APPROVED' OR approved_at IS NOT NULL),
    CHECK (status <> 'REJECTED' OR rejected_at IS NOT NULL)
);

CREATE TABLE financial_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(16) NOT NULL
        CHECK (entity_type IN ('COLLECTION','DONATION')),
    collection_id UUID REFERENCES financial_collections(id) ON DELETE CASCADE,
    donation_id UUID REFERENCES financial_donations(id) ON DELETE CASCADE,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(80) NOT NULL
        CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
    file_data BYTEA NOT NULL,
    file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 5242880),
    sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (octet_length(file_data) = file_size),
    CHECK (
        (entity_type = 'COLLECTION' AND collection_id IS NOT NULL AND donation_id IS NULL)
        OR
        (entity_type = 'DONATION' AND donation_id IS NOT NULL AND collection_id IS NULL)
    )
);

CREATE TABLE agent_fund_accounts (
    agent_id UUID PRIMARY KEY REFERENCES agent_profiles(user_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_fund_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agent_fund_accounts(agent_id),
    direction VARCHAR(8) NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    transaction_type VARCHAR(40) NOT NULL,
    reference VARCHAR(100),
    description TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reconciliation_id UUID,
    UNIQUE (agent_id, reference)
);

CREATE TABLE agent_fund_reconciliations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agent_fund_accounts(agent_id),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    statement_balance NUMERIC(14,2) NOT NULL,
    ledger_balance NUMERIC(14,2) NOT NULL,
    variance NUMERIC(14,2) NOT NULL,
    status VARCHAR(12) NOT NULL CHECK (status IN ('MATCHED','VARIANCE')),
    notes TEXT,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (period_end >= period_start),
    CHECK (variance = statement_balance - ledger_balance),
    CHECK ((status = 'MATCHED') = (variance = 0)),
    UNIQUE (agent_id, period_start, period_end)
);

ALTER TABLE agent_fund_transactions
    ADD CONSTRAINT agent_fund_transaction_reconciliation_fk
    FOREIGN KEY (reconciliation_id)
    REFERENCES agent_fund_reconciliations(id);

CREATE TABLE financial_idempotency (
    actor_id UUID NOT NULL REFERENCES users(id),
    idempotency_key VARCHAR(128) NOT NULL
        CHECK (length(idempotency_key) BETWEEN 8 AND 128),
    operation VARCHAR(100) NOT NULL,
    request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
    response_status SMALLINT,
    response_body JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (actor_id, idempotency_key),
    CHECK (
        (response_status IS NULL AND response_body IS NULL)
        OR
        (response_status BETWEEN 200 AND 299 AND response_body IS NOT NULL)
    )
);

CREATE INDEX financial_collections_status_date_idx
    ON financial_collections(status, collected_at DESC);
CREATE INDEX financial_collections_collector_date_idx
    ON financial_collections(collector_id, collected_at DESC);
CREATE INDEX financial_donations_status_date_idx
    ON financial_donations(status, donated_at DESC);
CREATE INDEX financial_donations_donor_date_idx
    ON financial_donations(donor_user_id, donated_at DESC);
CREATE INDEX financial_evidence_collection_idx
    ON financial_evidence(collection_id) WHERE collection_id IS NOT NULL;
CREATE INDEX financial_evidence_donation_idx
    ON financial_evidence(donation_id) WHERE donation_id IS NOT NULL;
CREATE UNIQUE INDEX financial_evidence_collection_digest_idx
    ON financial_evidence(collection_id, sha256) WHERE collection_id IS NOT NULL;
CREATE UNIQUE INDEX financial_evidence_donation_digest_idx
    ON financial_evidence(donation_id, sha256) WHERE donation_id IS NOT NULL;
CREATE INDEX agent_fund_transactions_agent_date_idx
    ON agent_fund_transactions(agent_id, occurred_at DESC);
CREATE INDEX agent_fund_transactions_reconciliation_idx
    ON agent_fund_transactions(reconciliation_id)
    WHERE reconciliation_id IS NOT NULL;
CREATE INDEX agent_fund_reconciliations_agent_date_idx
    ON agent_fund_reconciliations(agent_id, period_end DESC);
CREATE INDEX financial_idempotency_created_idx
    ON financial_idempotency(created_at);

INSERT INTO permissions(code, description) VALUES
('finance.collection.read', 'View financial collections'),
('finance.collection.create', 'Create financial collections'),
('finance.collection.update', 'Update or cancel financial collections'),
('finance.collection.verify', 'Verify financial collections'),
('finance.collection.approve', 'Approve financial collections'),
('finance.collection.reject', 'Reject financial collections'),
('finance.donation.read', 'View donations'),
('finance.donation.create', 'Record donations'),
('finance.donation.update', 'Update or cancel donations'),
('finance.donation.verify', 'Verify donations'),
('finance.donation.approve', 'Approve donations'),
('finance.donation.reject', 'Reject donations'),
('finance.evidence.read', 'Download private financial evidence'),
('finance.evidence.upload', 'Upload private financial evidence'),
('finance.settings.read', 'View financial settings'),
('finance.settings.update', 'Update non-live financial settings'),
('finance.agent_funds.read', 'View agent funds and transactions'),
('finance.agent_funds.write', 'Record agent fund transactions'),
('finance.agent_funds.reconcile', 'Reconcile agent funds'),
('finance.stats.read', 'View financial aggregate statistics')
ON CONFLICT (code) DO UPDATE
SET description = EXCLUDED.description;

COMMIT;
