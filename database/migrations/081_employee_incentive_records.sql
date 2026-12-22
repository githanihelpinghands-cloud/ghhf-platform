BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_incentive_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES users(id),
  incentive_rule_id uuid NOT NULL REFERENCES employee_incentive_rules(id),
  calculation_inputs jsonb NOT NULL DEFAULT '{}',
  calculated_amount numeric(18,2) NOT NULL DEFAULT 0,
  source_event_id uuid,
  approval_status character varying(30) NOT NULL DEFAULT 'pending',
  approval_actor_id uuid REFERENCES users(id),
  approval_at timestamptz,
  salary_inclusion_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
