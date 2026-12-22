BEGIN;

SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='90s';

DO $guard$
BEGIN
    IF current_database() NOT IN ('ghhf_v2','ghhf_finance_qa') THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;
    IF to_regclass('public.users') IS NULL
       OR to_regclass('public.financial_donations') IS NULL
       OR to_regclass('public.financial_transactions') IS NULL
       OR to_regclass('public.financial_journals') IS NULL
       OR to_regclass('public.feature_flags') IS NULL THEN
        RAISE EXCEPTION 'MASTER17 prerequisites are missing';
    END IF;
    IF (SELECT count(*) FROM roles) <> 6 THEN
        RAISE EXCEPTION 'Unexpected role architecture';
    END IF;
END
$guard$;

CREATE TABLE donation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_id UUID NOT NULL REFERENCES users(id),
    requester_role TEXT NOT NULL CHECK(requester_role IN
        ('ADMIN','SUB_ADMIN','EMPLOYEE','AGENT','SUB_AGENT','MEMBER')),
    title TEXT NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
    purpose TEXT NOT NULL CHECK(length(btrim(purpose)) BETWEEN 1 AND 1000),
    description TEXT NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 10000),
    requested_amount NUMERIC(18,2) NOT NULL CHECK(requested_amount>0),
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN
        ('DRAFT','PENDING','APPROVED','REJECTED','ACTIVE','COMPLETED','EXPIRED','CANCELLED')),
    submitted_at TIMESTAMPTZ,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    rejected_by UUID REFERENCES users(id),
    rejected_at TIMESTAMPTZ,
    decision_reason TEXT CHECK(decision_reason IS NULL OR length(decision_reason)<=1000),
    campaign_id UUID UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK(ends_at>starts_at),
    CHECK(approved_by IS NULL OR approved_by<>requester_id),
    CHECK(status<>'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CHECK(status<>'REJECTED' OR (rejected_by IS NOT NULL AND rejected_at IS NOT NULL))
);

CREATE TABLE donation_request_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES donation_requests(id),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    original_name TEXT NOT NULL CHECK(length(btrim(original_name)) BETWEEN 1 AND 255),
    mime_type TEXT NOT NULL CHECK(mime_type IN
        ('image/jpeg','image/png','image/webp','application/pdf')),
    is_campaign_image BOOLEAN NOT NULL DEFAULT false,
    file_data BYTEA NOT NULL,
    file_size INTEGER NOT NULL CHECK(file_size BETWEEN 1 AND 5242880),
    sha256 TEXT NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK(octet_length(file_data)=file_size),
    UNIQUE(request_id,sha256)
);

CREATE TABLE donation_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL UNIQUE REFERENCES donation_requests(id),
    title TEXT NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
    purpose TEXT NOT NULL,
    description TEXT NOT NULL,
    target_amount NUMERIC(18,2) NOT NULL CHECK(target_amount>0),
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    image_file_id UUID REFERENCES donation_request_files(id),
    status TEXT NOT NULL DEFAULT 'APPROVED' CHECK(status IN
        ('APPROVED','ACTIVE','PAUSED','COMPLETED','EXPIRED','CANCELLED')),
    created_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID NOT NULL REFERENCES users(id),
    paused_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK(ends_at>starts_at)
);

ALTER TABLE donation_requests
    ADD CONSTRAINT donation_requests_campaign_fk
    FOREIGN KEY(campaign_id) REFERENCES donation_campaigns(id);

ALTER TABLE financial_donations
    ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES donation_campaigns(id);

CREATE TABLE campaign_recipients (
    campaign_id UUID NOT NULL REFERENCES donation_campaigns(id),
    user_id UUID NOT NULL REFERENCES users(id),
    role_code TEXT NOT NULL CHECK(role_code IN
        ('ADMIN','SUB_ADMIN','EMPLOYEE','AGENT','SUB_AGENT','MEMBER')),
    eligible BOOLEAN NOT NULL DEFAULT true,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(campaign_id,user_id)
);

CREATE TABLE campaign_popup_history (
    campaign_id UUID NOT NULL REFERENCES donation_campaigns(id),
    user_id UUID NOT NULL REFERENCES users(id),
    last_displayed_at TIMESTAMPTZ NOT NULL,
    display_count INTEGER NOT NULL DEFAULT 1 CHECK(display_count>0),
    PRIMARY KEY(campaign_id,user_id)
);

CREATE TABLE broadcast_message_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_key TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version>0),
    channel TEXT NOT NULL CHECK(channel IN ('IN_APP','SMS','WHATSAPP','EMAIL')),
    subject TEXT NOT NULL CHECK(length(btrim(subject)) BETWEEN 1 AND 200),
    body TEXT NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 10000),
    active BOOLEAN NOT NULL DEFAULT false,
    created_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(template_key,version),
    CHECK(approved_by IS NULL OR approved_by<>created_by)
);

CREATE TABLE broadcast_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value JSONB NOT NULL CHECK(jsonb_typeof(setting_value) IN
        ('object','array','string','number','boolean')),
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO broadcast_settings(setting_key,setting_value) VALUES
    ('timezone','"Asia/Kolkata"'::jsonb),
    ('reminder_times','["09:00","14:00","19:00"]'::jsonb),
    ('eligible_roles','["ADMIN","SUB_ADMIN","EMPLOYEE","AGENT","SUB_AGENT","MEMBER"]'::jsonb),
    ('popup_enabled','true'::jsonb),
    ('external_delivery_enabled','false'::jsonb)
ON CONFLICT(setting_key) DO NOTHING;

CREATE TABLE broadcast_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES donation_campaigns(id),
    channel TEXT NOT NULL CHECK(channel IN ('IN_APP','SMS','WHATSAPP','EMAIL')),
    scheduled_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'QUEUED' CHECK(status IN
        ('QUEUED','PROCESSING','COMPLETED','FAILED','CANCELLED')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
    locked_at TIMESTAMPTZ,
    last_error TEXT CHECK(last_error IS NULL OR length(last_error)<=1000),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(campaign_id,channel,scheduled_at)
);

CREATE TABLE broadcast_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES broadcast_jobs(id),
    campaign_id UUID NOT NULL REFERENCES donation_campaigns(id),
    user_id UUID NOT NULL REFERENCES users(id),
    channel TEXT NOT NULL CHECK(channel IN ('IN_APP','SMS','WHATSAPP','EMAIL')),
    status TEXT NOT NULL CHECK(status IN ('DELIVERED','SIMULATED','FAILED','SKIPPED')),
    provider_code TEXT NOT NULL CHECK(provider_code IN ('IN_APP','SIMULATED','DISABLED')),
    attempt_count INTEGER NOT NULL DEFAULT 1 CHECK(attempt_count>0),
    error_message TEXT CHECK(error_message IS NULL OR length(error_message)<=1000),
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(job_id,user_id,channel)
);

CREATE TABLE broadcast_delivery_attempts (
    id BIGSERIAL PRIMARY KEY,
    delivery_id UUID NOT NULL REFERENCES broadcast_deliveries(id),
    attempt_no INTEGER NOT NULL CHECK(attempt_no>0),
    status TEXT NOT NULL CHECK(status IN ('DELIVERED','SIMULATED','FAILED','SKIPPED')),
    provider_code TEXT NOT NULL CHECK(provider_code IN ('IN_APP','SIMULATED','DISABLED')),
    error_message TEXT CHECK(error_message IS NULL OR length(error_message)<=1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(delivery_id,attempt_no)
);

CREATE TABLE notification_consents (
    user_id UUID NOT NULL REFERENCES users(id),
    channel TEXT NOT NULL CHECK(channel IN ('SMS','WHATSAPP','EMAIL')),
    consented BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(user_id,channel)
);

CREATE TABLE in_app_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    delivery_id UUID NOT NULL UNIQUE REFERENCES broadcast_deliveries(id),
    campaign_id UUID NOT NULL REFERENCES donation_campaigns(id),
    user_id UUID NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE donation_broadcast_audit (
    id BIGSERIAL PRIMARY KEY,
    actor_id UUID REFERENCES users(id),
    entity_type TEXT NOT NULL,
    entity_id UUID,
    action TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(metadata)='object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE his_benefit_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_key TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version>0),
    title TEXT NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
    calculation_type TEXT NOT NULL CHECK(calculation_type IN
        ('FIXED','PERCENTAGE','TARGET','SLAB')),
    calculation_config JSONB NOT NULL CHECK(jsonb_typeof(calculation_config)='object'),
    eligibility_config JSONB NOT NULL CHECK(jsonb_typeof(eligibility_config)='object'),
    effective_from DATE NOT NULL,
    effective_until DATE,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','APPROVED','ARCHIVED')),
    created_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(rule_key,version),
    CHECK(effective_until IS NULL OR effective_until>=effective_from),
    CHECK(approved_by IS NULL OR approved_by<>created_by)
);

CREATE TABLE his_benefit_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    claimant_id UUID NOT NULL REFERENCES users(id),
    requester_role TEXT NOT NULL CHECK(requester_role IN
        ('SUB_ADMIN','EMPLOYEE','AGENT','SUB_AGENT','MEMBER')),
    rule_id UUID NOT NULL REFERENCES his_benefit_rules(id),
    inputs JSONB NOT NULL CHECK(jsonb_typeof(inputs)='object'),
    calculated_amount NUMERIC(18,2) NOT NULL CHECK(calculated_amount>=0),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN
        ('PENDING','APPROVED','REJECTED','CANCELLED')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    review_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK(reviewed_by IS NULL OR reviewed_by<>claimant_id)
);

CREATE TABLE his_claim_history (
    id BIGSERIAL PRIMARY KEY,
    claim_id UUID NOT NULL REFERENCES his_benefit_claims(id),
    actor_id UUID NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    old_value JSONB,
    new_value JSONB NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE yojana_schemes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scheme_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
    description TEXT NOT NULL,
    eligibility_config JSONB NOT NULL CHECK(jsonb_typeof(eligibility_config)='object'),
    starts_on DATE,
    ends_on DATE,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN
        ('DRAFT','PENDING','APPROVED','ACTIVE','PAUSED','COMPLETED','CANCELLED')),
    created_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK(ends_on IS NULL OR starts_on IS NULL OR ends_on>=starts_on),
    CHECK(approved_by IS NULL OR approved_by<>created_by)
);

CREATE TABLE yojana_beneficiaries (
    scheme_id UUID NOT NULL REFERENCES yojana_schemes(id),
    user_id UUID NOT NULL REFERENCES users(id),
    eligibility_data JSONB NOT NULL CHECK(jsonb_typeof(eligibility_data)='object'),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN
        ('PENDING','ELIGIBLE','INELIGIBLE','APPROVED','REJECTED')),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(scheme_id,user_id)
);

CREATE TABLE yojana_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scheme_id UUID REFERENCES yojana_schemes(id),
    campaign_key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
    target_amount NUMERIC(18,2) CHECK(target_amount IS NULL OR target_amount>0),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN
        ('DRAFT','PENDING','APPROVED','ACTIVE','PAUSED','COMPLETED','CANCELLED')),
    created_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK(ends_at IS NULL OR starts_at IS NULL OR ends_at>starts_at),
    CHECK(approved_by IS NULL OR approved_by<>created_by)
);

CREATE TABLE yojana_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES yojana_campaigns(id),
    financial_transaction_id UUID NOT NULL REFERENCES financial_transactions(id),
    amount NUMERIC(18,2) NOT NULL CHECK(amount>0),
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(campaign_id,financial_transaction_id)
);

CREATE OR REPLACE FUNCTION validate_yojana_allocation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    transaction_amount NUMERIC(18,2);
    posted BOOLEAN;
    allocated_amount NUMERIC(18,2);
    donation_approved BOOLEAN;
BEGIN
    SELECT t.amount, t.record_type='DONATION' AND t.status='POSTED' AND EXISTS(
        SELECT 1 FROM financial_journals j
        WHERE j.transaction_id=t.id AND j.status='POSTED'
    )
    INTO transaction_amount,posted
    FROM financial_transactions t
    WHERE t.id=NEW.financial_transaction_id
    FOR UPDATE;
    SELECT d.status='APPROVED' INTO donation_approved
    FROM financial_transactions t
    JOIN financial_donations d ON d.id=t.donation_id
    WHERE t.id=NEW.financial_transaction_id;
    IF transaction_amount IS NULL OR NOT posted OR donation_approved IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Only posted donation transactions may be allocated';
    END IF;
    SELECT COALESCE(sum(a.amount),0) INTO allocated_amount
    FROM yojana_allocations a
    WHERE a.financial_transaction_id=NEW.financial_transaction_id
      AND (TG_OP='INSERT' OR a.id<>NEW.id);
    IF allocated_amount+NEW.amount>transaction_amount THEN
        RAISE EXCEPTION 'Allocation exceeds the posted donation amount';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER yojana_allocation_integrity
BEFORE INSERT OR UPDATE ON yojana_allocations
FOR EACH ROW EXECUTE FUNCTION validate_yojana_allocation();

CREATE INDEX donation_requests_status_idx ON donation_requests(status,created_at DESC);
CREATE INDEX donation_requests_owner_idx ON donation_requests(requester_id,created_at DESC);
CREATE INDEX donation_campaigns_status_idx ON donation_campaigns(status,starts_at,ends_at);
CREATE INDEX campaign_recipients_user_idx ON campaign_recipients(user_id,campaign_id);
CREATE INDEX broadcast_jobs_due_idx ON broadcast_jobs(status,scheduled_at);
CREATE INDEX broadcast_deliveries_campaign_idx ON broadcast_deliveries(campaign_id,created_at DESC);
CREATE INDEX broadcast_delivery_attempts_delivery_idx ON broadcast_delivery_attempts(delivery_id,attempt_no);
CREATE INDEX in_app_notifications_user_idx ON in_app_notifications(user_id,created_at DESC);
CREATE UNIQUE INDEX broadcast_template_one_active_idx
    ON broadcast_message_templates(template_key,channel) WHERE active=true;
CREATE INDEX his_rules_effective_idx ON his_benefit_rules(status,effective_from,effective_until);
CREATE INDEX yojana_campaigns_status_idx ON yojana_campaigns(status,starts_at,ends_at);

INSERT INTO feature_flags(code,enabled) VALUES
    ('LIVE_BROADCASTS',FALSE),
    ('BROADCAST_DELIVERY',FALSE),
    ('BROADCAST_SMS',FALSE),
    ('BROADCAST_WHATSAPP',FALSE),
    ('BROADCAST_EMAIL',FALSE)
ON CONFLICT(code) DO NOTHING;

COMMIT;
