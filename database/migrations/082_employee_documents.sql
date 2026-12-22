BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES users(id),
  document_type character varying(50) NOT NULL,
  title character varying(255) NOT NULL,
  document_status character varying(30) NOT NULL DEFAULT 'draft',
  original_name text NOT NULL,
  mime_type text NOT NULL,
  file_size integer NOT NULL,
  file_path text NOT NULL,
  file_hash text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  issued_by uuid REFERENCES users(id),
  issued_at timestamptz,
  document_reference text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT employee_documents_status_check CHECK (document_status IN ('draft','issued','revoked','superseded'))
);
COMMIT;
