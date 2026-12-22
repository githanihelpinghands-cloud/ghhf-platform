BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_leave_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES users(id),
  leave_type_id uuid NOT NULL REFERENCES employee_leave_types(id),
  monthly_allowance integer NOT NULL DEFAULT 0,
  approved_leave integer NOT NULL DEFAULT 0,
  pending_leave integer NOT NULL DEFAULT 0,
  remaining_leave integer NOT NULL DEFAULT 0,
  leave_period text NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_leave_balances_unique UNIQUE (employee_id, leave_type_id, leave_period)
);
COMMIT;
