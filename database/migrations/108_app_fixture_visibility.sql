BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='10s';
DO $guard$
BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN
   RAISE EXCEPTION 'Wrong database';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION public.qa_fixture_visible(text,uuid,boolean) TO app_role;
SET LOCAL ROLE app_role;
SELECT count(*) FROM public.financial_collections c WHERE c.status <> 'CANCELLED' AND public.qa_fixture_visible('collection',c.id,false);
COMMIT;
