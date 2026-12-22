BEGIN;

CREATE SEQUENCE IF NOT EXISTS registration_application_seq START 1001;

CREATE TABLE IF NOT EXISTS registration_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_ref text NOT NULL UNIQUE,
  application_type text NOT NULL CHECK (application_type IN ('MEMBERSHIP', 'AGENT')),
  status text NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
    status IN (
      'SUBMITTED',
      'PENDING_REVIEW',
      'UNDER_VERIFICATION',
      'CORRECTION_REQUIRED',
      'APPROVED',
      'REJECTED'
    )
  ),
  user_id uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name varchar(150) NOT NULL,
  father_name varchar(150) NOT NULL,
  mother_name varchar(150) NOT NULL,
  spouse_name varchar(150),
  date_of_birth date NOT NULL,
  gender varchar(32) NOT NULL CHECK (gender IN ('FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY')),
  mobile_number varchar(20) NOT NULL,
  email varchar(254) NOT NULL,
  residential_address text NOT NULL,
  village_or_locality varchar(150) NOT NULL,
  city varchar(120) NOT NULL,
  district varchar(120) NOT NULL,
  state varchar(120) NOT NULL,
  pin_code varchar(10) NOT NULL,
  educational_qualification varchar(150),
  current_occupation varchar(150),
  relevant_experience text,
  preferred_working_district varchar(120),
  preferred_working_area varchar(150),
  reason_for_joining text,
  identity_document_type varchar(50),
  pan_provided boolean NOT NULL DEFAULT false,
  declaration_accepted boolean NOT NULL DEFAULT false,
  privacy_consent boolean NOT NULL DEFAULT false,
  consented_at timestamptz,
  preferred_language varchar(8) NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi')),
  idempotency_key varchar(128) UNIQUE,
  correction_reason text,
  rejection_reason text,
  review_notes text,
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reg_apps_agent_fields_chk CHECK (
    application_type <> 'AGENT'
    OR (
      educational_qualification IS NOT NULL
      AND current_occupation IS NOT NULL
      AND relevant_experience IS NOT NULL
      AND preferred_working_district IS NOT NULL
      AND preferred_working_area IS NOT NULL
      AND reason_for_joining IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reg_apps_active_email
  ON registration_applications (lower(email))
  WHERE status <> 'REJECTED';

CREATE UNIQUE INDEX IF NOT EXISTS idx_reg_apps_active_mobile
  ON registration_applications (mobile_number)
  WHERE status <> 'REJECTED';

CREATE INDEX IF NOT EXISTS idx_reg_apps_type_status_created
  ON registration_applications (application_type, status, created_at DESC);

CREATE TABLE IF NOT EXISTS registration_application_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid REFERENCES registration_applications(id) ON DELETE CASCADE,
  staged_token_hash text,
  application_type text NOT NULL CHECK (application_type IN ('MEMBERSHIP', 'AGENT')),
  document_type text NOT NULL CHECK (
    document_type IN ('PHOTOGRAPH', 'IDENTITY_PROOF', 'PAN_CARD', 'ADDRESS_PROOF', 'OTHER')
  ),
  document_subtype text,
  original_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  file_size integer NOT NULL CHECK (file_size >= 1 AND file_size <= 5242880),
  file_data bytea NOT NULL CHECK (octet_length(file_data) = file_size),
  sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  member_kyc_document_id uuid,
  reviewed_by uuid REFERENCES users(id),
  review_reason text,
  reviewed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_app_docs_application
  ON registration_application_documents (application_id, document_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reg_app_docs_staged_expiry
  ON registration_application_documents (expires_at)
  WHERE application_id IS NULL;

CREATE TABLE IF NOT EXISTS registration_application_history (
  id bigserial PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES registration_applications(id) ON DELETE CASCADE,
  previous_status text,
  new_status text NOT NULL,
  action text NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  actor_label text NOT NULL,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_app_history_app_created
  ON registration_application_history (application_id, created_at DESC);

COMMIT;
