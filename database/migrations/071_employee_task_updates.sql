BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_task_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES employee_tasks(id) ON DELETE CASCADE,
  updated_by uuid NOT NULL REFERENCES users(id),
  progress_percentage integer NOT NULL DEFAULT 0,
  status text,
  completion_evidence jsonb NOT NULL DEFAULT '[]',
  review_remarks text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
