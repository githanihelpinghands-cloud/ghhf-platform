DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified database is required';
  END IF;
END
$guard$;

CREATE TABLE public.qa_fixture_provenance (
  entity text NOT NULL CHECK (entity IN ('user','collection','donation','campaign','request','receipt',
    'custody','deposit','allocation','notification','withdrawal','account','mapping','workspace')),
  record_id uuid NOT NULL,
  evidence_source text NOT NULL CHECK (length(btrim(evidence_source)) BETWEEN 1 AND 200),
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(entity,record_id),
  CHECK (current_database()='ghhf_finance_qa')
);
REVOKE ALL ON public.qa_fixture_provenance FROM PUBLIC;

CREATE FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $function$
  SELECT current_database()<>'ghhf_finance_qa' OR explicitly_include IS TRUE OR NOT EXISTS (
    SELECT FROM public.qa_fixture_provenance f WHERE f.entity=$1 AND f.record_id=$2
  )
$function$;
REVOKE ALL ON FUNCTION public.qa_fixture_visible(text,uuid,boolean) FROM PUBLIC;
