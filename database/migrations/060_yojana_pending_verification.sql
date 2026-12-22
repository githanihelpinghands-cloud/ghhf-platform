BEGIN;
DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
ALTER TABLE yojana_applications ALTER COLUMN activated_on DROP NOT NULL,
  ALTER COLUMN beneficiary_id DROP NOT NULL,
  ADD COLUMN beneficiary_proposal jsonb,
  ADD CONSTRAINT yojana_beneficiary_identity_or_proposal CHECK (
    beneficiary_id IS NOT NULL OR (beneficiary_proposal IS NOT NULL AND jsonb_typeof(beneficiary_proposal)='object')
  ), ADD CONSTRAINT yojana_approved_verification_required CHECK (
    status <> 'APPROVED' OR (beneficiary_id IS NOT NULL AND activated_on IS NOT NULL)
  );
CREATE UNIQUE INDEX yojana_one_unverified_active_application
  ON yojana_applications(scheme_id,applicant_id)
  WHERE beneficiary_id IS NULL AND status NOT IN ('APPROVED','REJECTED','CANCELLED');
COMMIT;
