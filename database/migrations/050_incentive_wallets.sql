-- MASTER21: Incentive Wallets and Ledger System
-- Creates individual incentive wallets for Agents and Sub-Agents with immutable financial history

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF (SELECT count(*) FROM roles) <> 6 THEN
        RAISE EXCEPTION 'Unexpected role architecture';
    END IF;

    IF to_regclass('public.agent_profiles') IS NULL THEN
        RAISE EXCEPTION 'Agent profiles prerequisite missing';
    END IF;
END
$guard$;

-- Incentive Wallet table - one per Agent/Sub-Agent
CREATE TABLE incentive_wallets (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    lifetime_earnings NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (lifetime_earnings >= 0),
    direct_member_earnings NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (direct_member_earnings >= 0),
    network_earnings NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (network_earnings >= 0),
    pending_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
    approved_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (approved_balance >= 0),
    available_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
    reserved_withdrawal_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (reserved_withdrawal_amount >= 0),
    total_withdrawn NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_withdrawn >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        available_balance = approved_balance - reserved_withdrawal_amount
    )
);

-- Incentive Ledger - immutable transaction history
CREATE TABLE incentive_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_user_id UUID NOT NULL REFERENCES users(id),
    entry_type TEXT NOT NULL CHECK (entry_type IN (
        'DIRECT_MEMBER_REGISTRATION',
        'SUB_AGENT_REGISTRATION',
        'SUB_AGENT_MEMBER_REGISTRATION',
        'PARENT_AGENT_NETWORK',
        'WITHDRAWAL_RESERVATION',
        'WITHDRAWAL_RELEASE',
        'WITHDRAWAL_COMPLETION',
        'WITHDRAWAL_REJECTION',
        'ADJUSTMENT'
    )),
    source_entity_type TEXT NOT NULL CHECK (source_entity_type IN (
        'MEMBER',
        'SUB_AGENT',
        'AGENT',
        'WITHDRAWAL_REQUEST',
        'MANUAL'
    )),
    source_entity_id UUID,
    amount NUMERIC(14,2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'RESERVED', 'RELEASED', 'COMPLETED')),
    calculation_basis JSONB NOT NULL DEFAULT '{}',
    calculation_rules_version INTEGER NOT NULL DEFAULT 1,
    related_member_id UUID REFERENCES users(id),
    related_sub_agent_id UUID REFERENCES users(id),
    related_withdrawal_id UUID,
    description TEXT,
    created_by UUID REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for incentive ledger
CREATE INDEX incentive_ledger_wallet_idx ON incentive_ledger(wallet_user_id);
CREATE INDEX incentive_ledger_status_idx ON incentive_ledger(status);
CREATE INDEX incentive_ledger_source_idx ON incentive_ledger(source_entity_type, source_entity_id);
CREATE INDEX incentive_ledger_created_idx ON incentive_ledger(created_at DESC);
CREATE INDEX incentive_ledger_related_member_idx ON incentive_ledger(related_member_id);
CREATE INDEX incentive_ledger_related_sub_agent_idx ON incentive_ledger(related_sub_agent_id);

-- Agent/Sub-Agent bank details (masked in API responses; view-only for agents)
CREATE TABLE agent_bank_details (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    bank_name TEXT,
    branch TEXT,
    account_holder TEXT,
    account_number TEXT,
    ifsc_code TEXT,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Incentive Calculation Rules - versioned and configurable
CREATE TABLE incentive_rules (
    version INTEGER PRIMARY KEY DEFAULT 1,
    name TEXT NOT NULL,
    description TEXT,
    rules_json JSONB NOT NULL,
    effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
    effective_to DATE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activated_by UUID REFERENCES users(id),
    activated_at TIMESTAMPTZ,
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- Insert default incentive rules (unactivated - requires owner confirmation)
INSERT INTO incentive_rules(version, name, description, rules_json, effective_from, created_by)
VALUES (
    1,
    'MASTER21 Default Incentive Rules',
    'Owner confirmation required before activation. Rules A, B, C, D as specified in MASTER21 scope.',
    '{
        "ruleA": {
            "description": "Direct Agent Member registration",
            "firstMonthPercent": 10,
            "afterFirstMonthPercent": 5,
            "memberLimit": null
        },
        "ruleB": {
            "description": "Initial Sub-Agent registration",
            "parentAgentPercent": 1,
            "subAgentPercent": 9,
            "foundationPercent": 90,
            "oneTimeOnly": true
        },
        "ruleC": {
            "description": "Sub-Agent Member registrations during first month (exactly 30 days)",
            "parentAgentPercent": 1,
            "subAgentPercentFirst20": 9,
            "subAgentPercentAfter20": 5,
            "parentAgentContinues": true,
            "threshold": 20,
            "firstNineteenPercent": 9
        },
        "ruleD": {
            "description": "Sub-Agent Member registrations after first month",
            "parentAgentPercent": 1,
            "subAgentPercent": 5,
            "foundationPercent": 94
        },
        "unresolved": [
            "Eligible monetary base for percentage calculation",
            "Treatment of subsequent donations or renewals"
        ]
    }'::jsonb,
    CURRENT_DATE,
    NULL
) ON CONFLICT DO NOTHING;

-- Incentive Rule Versions history
CREATE TABLE incentive_rule_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version INTEGER NOT NULL REFERENCES incentive_rules(version),
    previous_version INTEGER REFERENCES incentive_rules(version),
    change_summary TEXT NOT NULL,
    changed_by UUID REFERENCES users(id),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Member registration attribution for incentive calculation
ALTER TABLE member_profiles 
ADD COLUMN IF NOT EXISTS registered_via_agent_id UUID REFERENCES agent_profiles(user_id),
ADD COLUMN IF NOT EXISTS registered_via_sub_agent_id UUID REFERENCES agent_profiles(user_id),
ADD COLUMN IF NOT EXISTS registration_amount NUMERIC(14,2),
ADD COLUMN IF NOT EXISTS incentive_calculated BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS incentive_calculation_version INTEGER,
ADD COLUMN IF NOT EXISTS first_month_boundary DATE;

-- Sub-Agent first month tracking
ALTER TABLE agent_profiles
ADD COLUMN IF NOT EXISTS first_month_end DATE,
ADD COLUMN IF NOT EXISTS sub_agent_member_count_first_month INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS total_sub_agent_member_count INTEGER NOT NULL DEFAULT 0;

-- Initialize incentive wallets for existing Agents and Sub-Agents
INSERT INTO incentive_wallets(user_id)
SELECT user_id FROM agent_profiles
WHERE user_id IN (SELECT id FROM users WHERE role_code IN ('AGENT', 'SUB_AGENT') AND active = TRUE)
ON CONFLICT DO NOTHING;

COMMIT;