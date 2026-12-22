-- MASTER28: Agent own-wallet withdrawals with manual payment
-- Allows Agents to submit withdrawal requests directly to ADMIN (no parent agent)
-- Adds manual payment recording columns for Agent withdrawals

BEGIN;

-- Make parent_agent_id nullable for Agent-initiated withdrawals
ALTER TABLE withdrawal_requests ALTER COLUMN parent_agent_id DROP NOT NULL;

-- Add manual payment columns
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS payment_evidence TEXT;

-- Replace complete_withdrawal trigger to handle both Sub-Agent and Agent flows
DROP TRIGGER IF EXISTS trg_complete_withdrawal ON withdrawal_requests;
DROP FUNCTION IF EXISTS complete_withdrawal();

CREATE OR REPLACE FUNCTION complete_withdrawal()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        -- Sub-Agent flow: APPROVED_FOR_PAYMENT -> PAID (after parent final approval)
        IF OLD.status = 'APPROVED_FOR_PAYMENT' AND NEW.status = 'PAID' THEN
            UPDATE incentive_wallets
            SET reserved_withdrawal_amount = reserved_withdrawal_amount - OLD.requested_amount,
                total_withdrawn = total_withdrawn + OLD.requested_amount,
                updated_at = NOW()
            WHERE user_id = NEW.sub_agent_id;

            INSERT INTO incentive_ledger (
                wallet_user_id, entry_type, source_entity_type, source_entity_id,
                amount, currency, status, calculation_basis, description, created_by
            ) VALUES (
                NEW.sub_agent_id, 'WITHDRAWAL_COMPLETION', 'WITHDRAWAL_REQUEST', NEW.id,
                OLD.requested_amount, OLD.currency, 'COMPLETED',
                jsonb_build_object('withdrawal_request_id', NEW.id, 'payment_reference', NEW.payment_reference),
                'Withdrawal payment completed', NEW.paid_by
            );
        END IF;

        -- Agent own-wallet flow: ADMIN_APPROVED -> PAID (manual payment, no parent agent)
        IF OLD.status = 'ADMIN_APPROVED' AND NEW.status = 'PAID' THEN
            UPDATE incentive_wallets
            SET reserved_withdrawal_amount = reserved_withdrawal_amount - OLD.requested_amount,
                total_withdrawn = total_withdrawn + OLD.requested_amount,
                updated_at = NOW()
            WHERE user_id = NEW.sub_agent_id;

            INSERT INTO incentive_ledger (
                wallet_user_id, entry_type, source_entity_type, source_entity_id,
                amount, currency, status, calculation_basis, description, created_by
            ) VALUES (
                NEW.sub_agent_id, 'WITHDRAWAL_COMPLETION', 'WITHDRAWAL_REQUEST', NEW.id,
                OLD.requested_amount, OLD.currency, 'COMPLETED',
                jsonb_build_object('withdrawal_request_id', NEW.id, 'payment_reference', NEW.payment_reference, 'payment_method', NEW.payment_method, 'payment_evidence', NEW.payment_evidence),
                'Withdrawal payment completed (manual)', NEW.paid_by
            );
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_complete_withdrawal
AFTER UPDATE ON withdrawal_requests
FOR EACH ROW EXECUTE FUNCTION complete_withdrawal();

COMMIT;
