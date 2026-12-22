BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_incentive_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eligible_employee_id uuid REFERENCES users(id),
  eligible_designation_id uuid REFERENCES designations(id),
  calculation_method character varying(50) NOT NULL,
  monetary_base numeric(18,2),
  rate numeric(18,2),
  amount numeric(18,2),
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  source_event character varying(100),
  targets jsonb NOT NULL DEFAULT '{}',
  applicable_limits jsonb NOT NULL DEFAULT '{}',
  rule_version text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  approval_required boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
