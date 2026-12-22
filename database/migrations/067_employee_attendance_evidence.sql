BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_attendance_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id uuid NOT NULL REFERENCES employee_attendance(id) ON DELETE CASCADE,
  evidence_type character varying(30) NOT NULL,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  file_size integer NOT NULL,
  file_path text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  uploaded_by uuid NOT NULL REFERENCES users(id)
);
COMMIT;
