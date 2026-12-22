BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_title character varying(255) NOT NULL,
  task_description text,
  assigned_to uuid NOT NULL REFERENCES users(id),
  assigned_by uuid NOT NULL REFERENCES users(id),
  priority character varying(30) NOT NULL DEFAULT 'medium',
  start_date timestamptz NOT NULL DEFAULT now(),
  deadline timestamptz NOT NULL,
  status character varying(30) NOT NULL DEFAULT 'assigned',
  supporting_attachments jsonb NOT NULL DEFAULT '[]',
  submission_evidence jsonb NOT NULL DEFAULT '[]',
  review_remarks text,
  final_approval_actor_id uuid REFERENCES users(id),
  final_approval_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_tasks_status_check CHECK (status IN ('assigned','accepted','in_progress','submitted_for_approval','completed','returned_for_correction','cancelled'))
);
COMMIT;
