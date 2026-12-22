BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES users(id),
  leave_type_id uuid NOT NULL REFERENCES employee_leave_types(id),
  start_date date NOT NULL,
  end_date date NOT NULL,
  requested_duration numeric(5,2) NOT NULL,
  reason text NOT NULL,
  supporting_documents jsonb NOT NULL DEFAULT '[]',
  submission_timestamp timestamptz NOT NULL DEFAULT now(),
  approval_remarks text,
  status character varying(30) NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_leave_requests_status_check CHECK (status IN ('draft','pending','approved','rejected','cancelled'))
);
COMMIT;
