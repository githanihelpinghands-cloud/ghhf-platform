BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_work_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date date NOT NULL,
  employee_id uuid NOT NULL REFERENCES users(id),
  completed_activities text NOT NULL,
  pending_responsibilities text,
  work_description text,
  challenges text,
  supporting_attachments jsonb NOT NULL DEFAULT '[]',
  submission_history jsonb NOT NULL DEFAULT '[]',
  admin_review text,
  authorized_feedback text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_work_reports_date_unique UNIQUE (employee_id, report_date)
);
COMMIT;
