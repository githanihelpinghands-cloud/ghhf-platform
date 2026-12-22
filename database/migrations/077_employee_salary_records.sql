BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_salary_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES users(id),
  salary_month text NOT NULL,
  salary_configuration_version text NOT NULL,
  basic_salary numeric(18,2) NOT NULL DEFAULT 0,
  allowances numeric(18,2) NOT NULL DEFAULT 0,
  approved_incentive_components numeric(18,2) NOT NULL DEFAULT 0,
  recorded_deductions numeric(18,2) NOT NULL DEFAULT 0,
  gross_earnings numeric(18,2) NOT NULL DEFAULT 0,
  net_earnings numeric(18,2) NOT NULL DEFAULT 0,
  approval_status character varying(30) NOT NULL DEFAULT 'pending',
  payment_status character varying(30) NOT NULL DEFAULT 'unpaid',
  actual_payment_reference text,
  supporting_evidence jsonb NOT NULL DEFAULT '[]',
  recorded_by uuid REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_salary_records_unique UNIQUE (employee_id, salary_month),
  CONSTRAINT employee_salary_records_approval_check CHECK (approval_status IN ('pending','approved','rejected'))
);
COMMIT;
