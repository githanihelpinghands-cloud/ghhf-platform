BEGIN;

DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
    RAISE EXCEPTION 'Verified local migration target required';
  END IF;
END
$guard$;

CREATE TABLE public.agent_collection_photo_intake (
  collection_id uuid PRIMARY KEY REFERENCES public.financial_collections(id),
  uploaded_by uuid NOT NULL REFERENCES public.users(id),
  mime_type text NOT NULL,
  file_data bytea NOT NULL CHECK (public.is_collection_image(mime_type, file_data)),
  sha256 text NOT NULL CHECK (sha256 = encode(public.digest(file_data, 'sha256'), 'hex')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

REVOKE ALL ON public.agent_collection_photo_intake FROM PUBLIC;

COMMIT;
