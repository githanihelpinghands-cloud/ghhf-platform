-- MASTER21: Withdrawal Approval Workflow
-- Implements the mandatory Sub-Agent → Parent Agent → ADMIN → Parent Agent final approval workflow

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF to_regclass('public.incentive_wallets') IS NULL THEN
        RAISE EXCEPTION 'Incentive wallets prerequisite missing (migration 050)';
    END IF;
END
$guard$;

-- Withdrawal Requests table
CREATE TABLE withdrawal_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_agent_id UUID NOT NULL REFERENCES users(id),
    parent_agent_id UUID NOT NULL REFERENCES users(id),
    requested_amount NUMERIC(14,2) NOT NULL CHECK (requested_amount > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
        'SUBMITTED',
        'PARENT_REVIEW',
        'ADMIN_REVIEW',
        'ADMIN_APPROVED',
        'ADMIN_REJECTED',
        'PARENT_FINAL_APPROVAL',
        'PARENT_FINAL_REJECTED',
        'APPROVED_FOR_PAYMENT',
        'PAID',
        'CANCELLED'
    )),
    -- Document references (stored as document IDs, actual files in separate storage)
    pan_card_document_id UUID,
    aadhaar_card_document_id UUID,
    bank_account_document_id UUID,
    -- Bank details for payment
    bank_name TEXT,
    bank_branch TEXT,
    account_holder_name TEXT,
    account_number TEXT,
    ifsc_code TEXT,
    -- Workflow tracking
    parent_agent_reviewed_by UUID REFERENCES users(id),
    parent_agent_reviewed_at TIMESTAMPTZ,
    parent_agent_review_reason TEXT,
    admin_reviewed_by UUID REFERENCES users(id),
    admin_reviewed_at TIMESTAMPTZ,
    admin_review_reason TEXT,
    parent_final_approved_by UUID REFERENCES users(id),
    parent_final_approved_at TIMESTAMPTZ,
    parent_final_reason TEXT,
    paid_by UUID REFERENCES users(id),
    paid_at TIMESTAMPTZ,
    payment_reference TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (parent_agent_id IS DISTINCT FROM sub_agent_id)
);

-- Withdrawal Documents table (metadata only, files stored securely)
CREATE TABLE withdrawal_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    withdrawal_request_id UUID NOT NULL REFERENCES withdrawal_requests(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL CHECK (document_type IN ('PAN_CARD', 'AADHAAR_CARD', 'BANK_ACCOUNT')),
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
    file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 5242880),
    sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Withdrawal Audit History - immutable workflow tracking
CREATE TABLE withdrawal_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    withdrawal_request_id UUID NOT NULL REFERENCES withdrawal_requests(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES users(id),
    action TEXT NOT NULL CHECK (action IN (
        'SUBMITTED',
        'PARENT_REVIEW_STARTED',
        'PARENT_FORWARDED_TO_ADMIN',
        'PARENT_RETURNED_TO_SUB_AGENT',
        'ADMIN_APPROVED',
        'ADMIN_REJECTED',
        'PARENT_FINAL_APPROVED',
        'PARENT_FINAL_REJECTED',
        'PAYMENT_PROCESSED',
        'CANCELLED'
    )),
    from_status TEXT,
    to_status TEXT NOT NULL,
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX withdrawal_requests_sub_agent_idx ON withdrawal_requests(sub_agent_id);
CREATE INDEX withdrawal_requests_parent_agent_idx ON withdrawal_requests(parent_agent_id);
CREATE INDEX withdrawal_requests_status_idx ON withdrawal_requests(status);
CREATE INDEX withdrawal_requests_created_idx ON withdrawal_requests(created_at DESC);
CREATE INDEX withdrawal_documents_request_idx ON withdrawal_documents(withdrawal_request_id);
CREATE INDEX withdrawal_audit_request_idx ON withdrawal_audit_log(withdrawal_request_id);

-- Function to get parent agent for a sub-agent
CREATE OR REPLACE FUNCTION get_parent_agent(sub_agent_user_id UUID)
RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT ap.parent_agent_id
    FROM agent_profiles ap
    WHERE ap.user_id = sub_agent_user_id
$$;

-- Function to validate withdrawal amount against available balance
CREATE OR REPLACE FUNCTION validate_withdrawal_amount(p_sub_agent_id UUID, p_amount NUMERIC)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
    SELECT iw.available_balance >= p_amount
    FROM incentive_wallets iw
    WHERE iw.user_id = p_sub_agent_id
$$;

-- Trigger function to reserve balance on withdrawal submission
CREATE OR REPLACE FUNCTION reserve_withdrawal_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.status = 'SUBMITTED' THEN
        UPDATE incentive_wallets
        SET reserved_withdrawal_amount = reserved_withdrawal_amount + NEW.requested_amount,
            available_balance = available_balance - NEW.requested_amount,
            updated_at = NOW()
        WHERE user_id = NEW.sub_agent_id;
        
        -- Create ledger entry for reservation
        INSERT INTO incentive_ledger (
            wallet_user_id, entry_type, source_entity_type, source_entity_id,
            amount, currency, status, calculation_basis, description, created_by
        ) VALUES (
            NEW.sub_agent_id, 'WITHDRAWAL_RESERVATION', 'WITHDRAWAL_REQUEST', NEW.id,
            NEW.requested_amount, NEW.currency, 'RESERVED',
            jsonb_build_object('withdrawal_request_id', NEW.id),
            'Balance reserved for withdrawal request', NEW.sub_agent_id
        );
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_reserve_withdrawal_balance
AFTER INSERT ON withdrawal_requests
FOR EACH ROW EXECUTE FUNCTION reserve_withdrawal_balance();

-- Trigger function to release balance on rejection
CREATE OR REPLACE FUNCTION release_withdrawal_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_amount NUMERIC(14,2);
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW') 
       AND NEW.status IN ('ADMIN_REJECTED', 'PARENT_FINAL_REJECTED', 'CANCELLED') THEN
        v_amount := OLD.requested_amount;
        
        UPDATE incentive_wallets
        SET reserved_withdrawal_amount = reserved_withdrawal_amount - v_amount,
            available_balance = available_balance + v_amount,
            updated_at = NOW()
        WHERE user_id = NEW.sub_agent_id;
        
        -- Create ledger entry for release
        INSERT INTO incentive_ledger (
            wallet_user_id, entry_type, source_entity_type, source_entity_id,
            amount, currency, status, calculation_basis, description, created_by
        ) VALUES (
            NEW.sub_agent_id, 'WITHDRAWAL_RELEASE', 'WITHDRAWAL_REQUEST', NEW.id,
            v_amount, NEW.currency, 'RELEASED',
            jsonb_build_object('withdrawal_request_id', NEW.id, 'rejection_reason', NEW.admin_review_reason),
            'Withdrawal reservation released due to rejection', NEW.admin_reviewed_by
        );
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_release_withdrawal_balance
AFTER UPDATE ON withdrawal_requests
FOR EACH ROW EXECUTE FUNCTION release_withdrawal_balance();

-- Trigger function to complete withdrawal on payment
CREATE OR REPLACE FUNCTION complete_withdrawal()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status = 'APPROVED_FOR_PAYMENT' AND NEW.status = 'PAID' THEN
        UPDATE incentive_wallets
        SET reserved_withdrawal_amount = reserved_withdrawal_amount - OLD.requested_amount,
            total_withdrawn = total_withdrawn + OLD.requested_amount,
            updated_at = NOW()
        WHERE user_id = NEW.sub_agent_id;
        
        -- Create ledger entry for completion
        INSERT INTO incentive_ledger (
            wallet_user_id, entry_type, source_entity_type, source_entity_id,
            amount, currency, status, calculation_basis, description, created_by
        ) VALUES (
            NEW.sub_agent_id, 'WITHDRAWAL_COMPLETION', 'WITHDRAWAL_REQUEST', NEW.id,
            OLD.requested_amount, NEW.currency, 'COMPLETED',
            jsonb_build_object('withdrawal_request_id', NEW.id, 'payment_reference', NEW.payment_reference),
            'Withdrawal payment completed', NEW.paid_by
        );
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_complete_withdrawal
AFTER UPDATE ON withdrawal_requests
FOR EACH ROW EXECUTE FUNCTION complete_withdrawal();

-- Audit log trigger for withdrawal workflow
CREATE OR REPLACE FUNCTION audit_withdrawal_workflow()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_action TEXT;
    v_from_status TEXT;
    v_to_status TEXT;
    v_reason TEXT;
    v_actor UUID;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_action := 'SUBMITTED';
        v_from_status := NULL;
        v_to_status := NEW.status;
        v_reason := NEW.reason;
        v_actor := NEW.sub_agent_id;
    ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
        v_from_status := OLD.status;
        v_to_status := NEW.status;
        
        CASE NEW.status
            WHEN 'PARENT_REVIEW' THEN
                v_action := 'PARENT_REVIEW_STARTED';
                v_actor := NEW.parent_agent_reviewed_by;
                v_reason := NEW.parent_agent_review_reason;
            WHEN 'ADMIN_REVIEW' THEN
                v_action := 'PARENT_FORWARDED_TO_ADMIN';
                v_actor := NEW.parent_agent_reviewed_by;
                v_reason := NEW.parent_agent_review_reason;
            WHEN 'ADMIN_APPROVED' THEN
                v_action := 'ADMIN_APPROVED';
                v_actor := NEW.admin_reviewed_by;
                v_reason := NEW.admin_review_reason;
            WHEN 'ADMIN_REJECTED' THEN
                v_action := 'ADMIN_REJECTED';
                v_actor := NEW.admin_reviewed_by;
                v_reason := NEW.admin_review_reason;
            WHEN 'PARENT_FINAL_APPROVAL' THEN
                v_action := 'PARENT_FINAL_APPROVED';
                v_actor := NEW.parent_final_approved_by;
                v_reason := NEW.parent_final_reason;
            WHEN 'PARENT_FINAL_REJECTED' THEN
                v_action := 'PARENT_FINAL_REJECTED';
                v_actor := NEW.parent_final_approved_by;
                v_reason := NEW.parent_final_reason;
            WHEN 'APPROVED_FOR_PAYMENT' THEN
                v_action := 'PARENT_FINAL_APPROVED';
                v_actor := NEW.parent_final_approved_by;
                v_reason := NEW.parent_final_reason;
            WHEN 'PAID' THEN
                v_action := 'PAYMENT_PROCESSED';
                v_actor := NEW.paid_by;
                v_reason := 'Payment completed with reference: ' || COALESCE(NEW.payment_reference, 'N/A');
            WHEN 'CANCELLED' THEN
                v_action := 'CANCELLED';
                v_actor := COALESCE(NEW.parent_agent_reviewed_by, NEW.admin_reviewed_by, NEW.sub_agent_id);
                v_reason := 'Withdrawal cancelled';
            ELSE
                v_action := 'STATUS_CHANGE';
                v_actor := COALESCE(NEW.parent_agent_reviewed_by, NEW.admin_reviewed_by, NEW.sub_agent_id);
                v_reason := 'Status changed to ' || NEW.status;
        END CASE;
    END IF;
    
    IF v_action IS NOT NULL THEN
        INSERT INTO withdrawal_audit_log (
            withdrawal_request_id, actor_id, action, from_status, to_status, reason, metadata
        ) VALUES (
            COALESCE(NEW.id, OLD.id), v_actor, v_action, v_from_status, v_to_status, v_reason,
            jsonb_build_object('amount', COALESCE(NEW.requested_amount, OLD.requested_amount))
        );
    END IF;
    
    RETURN NEW;
END $$;

CREATE TRIGGER trg_audit_withdrawal_workflow
AFTER INSERT OR UPDATE ON withdrawal_requests
FOR EACH ROW EXECUTE FUNCTION audit_withdrawal_workflow();

COMMIT;