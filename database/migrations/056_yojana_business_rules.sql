BEGIN;
DO $$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;

CREATE TABLE yojana_membership_activation (
  user_id uuid PRIMARY KEY REFERENCES users,
  activated_on date NOT NULL,
  confirmed_by uuid NOT NULL REFERENCES users,
  confirmed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE yojana_verified_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  foundation_reference uuid NOT NULL UNIQUE,
  beneficiary_name text NOT NULL,
  birth_date date NOT NULL,
  verified_by uuid NOT NULL REFERENCES users
);
CREATE TABLE yojana_verified_relationships (
  beneficiary_id uuid REFERENCES yojana_verified_people,
  applicant_id uuid REFERENCES users,
  relationship text NOT NULL CHECK (relationship IN ('PARENT','LEGAL_GUARDIAN')),
  verified_by uuid NOT NULL REFERENCES users,
  PRIMARY KEY (beneficiary_id,applicant_id)
);
CREATE TABLE yojana_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id uuid NOT NULL REFERENCES yojana_schemes,
  configuration_version text NOT NULL,
  applicant_id uuid NOT NULL REFERENCES users,
  beneficiary_id uuid NOT NULL REFERENCES yojana_verified_people,
  relationship text NOT NULL,
  submitted_by uuid NOT NULL REFERENCES users,
  submitted_role text NOT NULL REFERENCES roles(code),
  assigned_agent_id uuid REFERENCES users,
  parent_agent_id uuid REFERENCES users,
  activated_on date NOT NULL,
  submitted_on date,
  planned_marriage date,
  groom_birth_date date,
  marriage_on date,
  benefit_amount numeric(14,2) NOT NULL CHECK (benefit_amount>0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN
    ('DRAFT','PENDING_AGENT','PENDING_ADMIN','CORRECTION_REQUIRED','AWAITING_MARRIAGE','PENDING_FINAL_VERIFICATION','VERIFIED','APPROVED','REJECTED','CANCELLED')),
  verified_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX yojana_one_lifetime_approval
  ON yojana_applications(scheme_id,beneficiary_id) WHERE status='APPROVED';
CREATE TABLE yojana_application_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES yojana_applications,
  requirement text NOT NULL,
  mime_type text NOT NULL,
  file_data bytea NOT NULL,
  file_digest text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users,
  verified_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(application_id,file_digest)
);
CREATE INDEX yojana_document_revisions ON yojana_application_documents(application_id,requirement,created_at DESC);
CREATE TABLE yojana_disbursements (
  application_id uuid PRIMARY KEY REFERENCES yojana_applications,
  approved_amount numeric(14,2) NOT NULL CHECK (approved_amount>0),
  status text NOT NULL DEFAULT 'PENDING_DISBURSEMENT',
  paid_amount numeric(14,2), payment_method text, payment_reference text, paid_on date,
  evidence_id uuid REFERENCES yojana_application_documents,
  recorded_by uuid REFERENCES users, verified_by uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON yojana_membership_activation,yojana_verified_people,yojana_verified_relationships,
  yojana_applications,yojana_application_documents,yojana_disbursements FROM PUBLIC;
INSERT INTO permissions(code,description) VALUES ('yojana.application.assist','Submit assisted Yojana applications')
ON CONFLICT(code) DO NOTHING;
COMMIT;
