-- MASTER25-F-R8: Step 1 - Add missing columns to financial_collections and member_profiles
-- Required before applying migrations 053, 092-095

BEGIN;

-- Add missing columns to financial_collections
ALTER TABLE financial_collections 
ADD COLUMN IF NOT EXISTS cash_custody_agent_id UUID,
ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(120),
ADD COLUMN IF NOT EXISTS incentive_classification TEXT,
ADD COLUMN IF NOT EXISTS incentive_calculated BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS incentive_calculation_version INTEGER,
ADD COLUMN IF NOT EXISTS agent_activation_date DATE,
ADD COLUMN IF NOT EXISTS sub_agent_activation_date DATE;

-- Add FK for cash_custody_agent_id
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'financial_collections_cash_custody_agent_id_fkey'
    ) THEN
        ALTER TABLE financial_collections
        ADD CONSTRAINT financial_collections_cash_custody_agent_id_fkey
        FOREIGN KEY (cash_custody_agent_id) REFERENCES agent_profiles(user_id);
    END IF;
END $$;

-- Add check constraint for incentive_classification
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.check_constraints 
        WHERE constraint_name = 'financial_collections_incentive_classification_check'
    ) THEN
        ALTER TABLE financial_collections
        ADD CONSTRAINT financial_collections_incentive_classification_check
        CHECK (incentive_classification = ANY (ARRAY['REGISTRATION_INCENTIVE'::text, 'COLLECTION_INCENTIVE'::text, 'NO_INCENTIVE'::text]));
    END IF;
END $$;

-- Add indexes
CREATE INDEX IF NOT EXISTS financial_collections_incentive_class_idx ON financial_collections(incentive_classification);
CREATE INDEX IF NOT EXISTS financial_collections_incentive_calc_idx ON financial_collections(incentive_calculated);

-- Add missing columns to member_profiles
ALTER TABLE member_profiles 
ADD COLUMN IF NOT EXISTS initial_registration_amount NUMERIC(14,2),
ADD COLUMN IF NOT EXISTS registration_incentive_calculated BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS registration_incentive_version INTEGER,
ADD COLUMN IF NOT EXISTS first_month_boundary DATE;

CREATE INDEX IF NOT EXISTS member_profiles_reg_incentive_idx ON member_profiles(registration_incentive_calculated);

COMMIT;
