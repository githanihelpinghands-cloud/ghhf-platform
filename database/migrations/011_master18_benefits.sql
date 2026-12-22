BEGIN;
DO $$
BEGIN
  IF current_database() NOT IN ('ghhf_finance_qa','ghhf_v2') THEN
    RAISE EXCEPTION 'Unexpected database';
  END IF;
END $$;
ALTER TABLE his_benefit_claims ADD COLUMN created_by uuid REFERENCES users(id);
ALTER TABLE yojana_beneficiaries ADD COLUMN review_reason text;
ALTER TABLE yojana_campaigns ADD COLUMN donation_campaign_id uuid UNIQUE REFERENCES donation_campaigns(id);
CREATE TABLE benefit_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid REFERENCES his_benefit_claims(id),
  scheme_id uuid,
  beneficiary_id uuid,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  original_name text NOT NULL CHECK (length(original_name) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/png','image/jpeg','image/webp')),
  file_data bytea NOT NULL CHECK (octet_length(file_data) BETWEEN 1 AND 5242880),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (scheme_id, beneficiary_id) REFERENCES yojana_beneficiaries(scheme_id,user_id),
  CHECK ((claim_id IS NOT NULL AND scheme_id IS NULL AND beneficiary_id IS NULL)
    OR (claim_id IS NULL AND scheme_id IS NOT NULL AND beneficiary_id IS NOT NULL))
);
CREATE INDEX benefit_evidence_claim_idx ON benefit_evidence(claim_id);
CREATE INDEX benefit_evidence_beneficiary_idx ON benefit_evidence(scheme_id,beneficiary_id);
COMMIT;
