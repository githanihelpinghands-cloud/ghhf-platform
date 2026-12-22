DO $$ BEGIN
IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
RAISE EXCEPTION 'R7 rehearsal database required';
END IF;
END $$;

SET LOCAL lock_timeout='5s';
ALTER TABLE financial_collections ADD COLUMN payment_reference varchar(120);
ALTER TABLE financial_evidence ADD COLUMN evidence_kind text
    CHECK (evidence_kind IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED','CHEQUE_CLEARANCE'));
ALTER TABLE financial_collections ADD COLUMN cheque_cleared_at timestamptz;
ALTER TABLE financial_donations ADD COLUMN cheque_cleared_at timestamptz;
ALTER TABLE agent_deposits ADD COLUMN cheque_cleared_at timestamptz;
CREATE TABLE agent_deposit_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    deposit_id uuid NOT NULL REFERENCES agent_deposits(id),
    evidence_kind text NOT NULL CHECK (evidence_kind IN
        ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED','CHEQUE_CLEARANCE')),
    original_name varchar(255) NOT NULL,
    mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
    file_data bytea NOT NULL CHECK (octet_length(file_data) BETWEEN 1 AND 5242880),
    sha256 char(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    uploaded_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(deposit_id,sha256)
);
