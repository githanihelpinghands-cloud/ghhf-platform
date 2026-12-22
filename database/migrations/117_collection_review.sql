BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF NOT ((current_database()='ghhf_v2' AND (SELECT system_identifier FROM pg_control_system())=7714321797809405991)
 OR (current_database()='m28_submit_qa' AND (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 AND current_setting('ghhf.qa_cluster',true) IS NOT DISTINCT FROM (SELECT system_identifier::text FROM pg_control_system()))) THEN RAISE EXCEPTION 'Wrong database'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='ghhf_finance_owner' AND NOT (rolsuper OR rolcanlogin OR rolbypassrls OR rolcreaterole))
 OR pg_has_role('app_role','ghhf_finance_owner','MEMBER') THEN RAISE EXCEPTION 'Unsafe gateway owner'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='ghhf_finance.review_record(uuid,uuid,text,uuid,text,text,boolean)'::regprocedure AND prosecdef) IS DISTINCT FROM 'ed60b7730d99d84f189d59fd65143043' THEN RAISE EXCEPTION 'Unexpected review policy'; END IF;
END $guard$;
DO $patch$
DECLARE original text:=pg_get_functiondef('ghhf_finance.review_record(uuid,uuid,text,uuid,text,text,boolean)'::regprocedure);
needle text:='IF actor=payment.created_by OR (action=''approve'' AND actor=payment.verified_by) THEN';
BEGIN
 IF strpos(original,needle)=0 THEN RAISE EXCEPTION 'Review guard missing'; END IF;
 EXECUTE replace(original,needle,$new$IF actor=payment.created_by
 OR (action='approve' AND kind='collections' AND (actor_role IS DISTINCT FROM 'ADMIN' OR payment.created_by IS NULL))
 OR (action='approve' AND kind='donations' AND actor=payment.verified_by) THEN$new$);
END $patch$;
DO $trigger$
DECLARE original text:=pg_get_functiondef('public.fc_freeze()'::regprocedure);
needle text:='NEW.approved_by IN (OLD.verified_by, OLD.created_by, OLD.collector_id)';
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.fc_freeze()'::regprocedure) IS DISTINCT FROM 'cd273948482a21acddeeed67c94a6d7d'
 OR strpos(original,needle)=0 OR EXISTS(SELECT FROM pg_trigger WHERE tgfoid='public.fc_freeze()'::regprocedure AND tgrelid<>'public.financial_collections'::regclass)
 THEN RAISE EXCEPTION 'Unexpected collection trigger'; END IF;
 EXECUTE replace(replace(original,needle,$new$NEW.approved_by IN (OLD.created_by, OLD.collector_id)
        OR NOT EXISTS (SELECT FROM public.users u WHERE u.id=NEW.approved_by AND u.active AND u.role_code='ADMIN')$new$),
 'Independent final approval required','Authorized ADMIN collection approval required');
END $trigger$;
COMMIT;
