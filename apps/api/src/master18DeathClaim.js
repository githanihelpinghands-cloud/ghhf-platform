import { Pool } from "pg";
import { readFileSync } from "fs";
import { join } from "path";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const migrations = [
  `CREATE TABLE IF NOT EXISTS death_claims (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_reference text UNIQUE NOT NULL,
    requester_id uuid NOT NULL REFERENCES users(id),
    requester_role text NOT NULL,
    deceased_user_id uuid REFERENCES users(id),
    deceased_user_id_verified boolean NOT NULL DEFAULT false,
    claimant_name text NOT NULL,
    claimant_relationship text NOT NULL,
    claimant_category text NOT NULL,
    claimant_mobile text,
    claimant_email text,
    claimant_address text,
    death_date date NOT NULL,
    death_place text,
    death_cause text,
    death_certificate_number text,
    death_certificate_authority text,
    certificate_issue_date date,
    membership_eligible boolean NOT NULL DEFAULT false,
    membership_eligible_from date,
    normal_deadline date NOT NULL,
    is_late boolean NOT NULL DEFAULT false,
    late_exception boolean NOT NULL DEFAULT false,
    late_exception_reason text,
    late_exception_decided_by uuid REFERENCES users(id),
    late_exception_decided_at timestamp with time zone,
    benefit_amount numeric(18,2),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status = ANY (ARRAY['DRAFT','PENDING_AGENT_REVIEW','CORRECTION_REQUIRED','PENDING_ADMIN_REVIEW','UNDER_VERIFICATION','LATE_APPLICATION_REVIEW','APPROVED','REJECTED','CANCELLED'])),
    current_holder_id uuid REFERENCES users(id),
    current_holder_role text,
    routing_reason text,
    approved_amount numeric(18,2),
    approving_admin_id uuid REFERENCES users(id),
    approval_remarks text,
    approved_at timestamp with time zone,
    bank_account_holder text,
    bank_account_number text,
    bank_ifsc text,
    documents jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    version int NOT NULL DEFAULT 1,
    CHECK (benefit_amount IS NULL OR benefit_amount > 0),
    CHECK (approved_amount IS NULL OR approved_amount > 0),
    CHECK (death_date <= CURRENT_DATE)
  );

  CREATE INDEX IF NOT EXISTS idx_death_claims_requester ON death_claims(requester_id);
  CREATE INDEX IF NOT EXISTS idx_death_claims_status ON death_claims(status);
  CREATE INDEX IF NOT EXISTS idx_death_claims_deceased ON death_claims(deceased_user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_death_claims_one_approved ON death_claims(deceased_user_id) WHERE status='APPROVED' AND deceased_user_id IS NOT NULL;

  CREATE TABLE IF NOT EXISTS death_claim_documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    claim_id uuid NOT NULL REFERENCES death_claims(id) ON DELETE CASCADE,
    category text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size int NOT NULL,
    sha256 text NOT NULL,
    file_data bytea NOT NULL,
    uploaded_by uuid NOT NULL REFERENCES users(id),
    created_at timestamp with time zone NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_death_claim_documents_claim ON death_claim_documents(claim_id);

  CREATE TABLE IF NOT EXISTS death_claim_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    claim_id uuid NOT NULL REFERENCES death_claims(id) ON DELETE CASCADE,
    previous_status text,
    new_status text NOT NULL,
    actor_id uuid NOT NULL REFERENCES users(id),
    actor_role text NOT NULL,
    remarks text,
    created_at timestamp with time zone NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_death_claim_history_claim ON death_claim_history(claim_id);

  CREATE TABLE IF NOT EXISTS death_verification_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id),
    verified_by uuid NOT NULL REFERENCES users(id),
    evidence_reference text,
    reason text,
    verified_at timestamp with time zone NOT NULL DEFAULT now()
  );

  ALTER TABLE users ADD COLUMN IF NOT EXISTS is_deceased boolean NOT NULL DEFAULT false;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS deceased_at timestamp with time zone;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS deceased_by uuid REFERENCES users(id);
  ALTER TABLE users ADD COLUMN IF NOT EXISTS deceased_reason text;
`

];

async function run() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const m of migrations) await client.query(m);
    await client.query("COMMIT");
    console.log("MASTER18 Death Claim migration applied");
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(e);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}
run();
