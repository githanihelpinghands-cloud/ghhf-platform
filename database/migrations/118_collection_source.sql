BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF NOT ((current_database()='ghhf_v2' AND (SELECT system_identifier FROM pg_control_system())=7714321797809405991)
 OR (current_database() ~ '^review_[0-9]+$' AND (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 AND current_setting('ghhf.qa_cluster',true) IS NOT DISTINCT FROM (SELECT system_identifier::text FROM pg_control_system()))) THEN RAISE EXCEPTION 'Wrong database'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='ghhf_finance_owner' AND NOT (rolsuper OR rolcanlogin OR rolbypassrls OR rolcreaterole))
 OR pg_has_role('app_role','ghhf_finance_owner','MEMBER') THEN RAISE EXCEPTION 'Unsafe gateway owner'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='ghhf_finance.attach_evidence(uuid,uuid,text,uuid,text,text,text,bytea)'::regprocedure AND prosecdef AND proowner='ghhf_finance_owner'::regrole) IS DISTINCT FROM '0ea84f7589207dd9ecc5795609275c25' THEN RAISE EXCEPTION 'Unexpected evidence gateway'; END IF;
END $guard$;
-- Change only collection ledger source keys. Related member references stay unchanged.
DO $patch$
DECLARE original text:=pg_get_functiondef('public.process_incentive_calculation(uuid)'::regprocedure);
needle text:='''COLLECTION'', v_classification.member_id,';
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.process_incentive_calculation(uuid)'::regprocedure) IS DISTINCT FROM '2b74cfefecd490d74561bb5a412c4c84'
 OR array_length(string_to_array(original,needle),1)<>7 THEN RAISE EXCEPTION 'Unexpected incentive function'; END IF;
 EXECUTE replace(original,needle,'''COLLECTION'', v_queue.source_entity_id,');
END $patch$;
CREATE FUNCTION ghhf_finance.attach_collection_evidence(uuid,uuid,uuid,text,text,text,bytea)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT ghhf_finance.attach_evidence($1,$2,'collections',$3,$4,$5,$6,$7)
$fn$;
ALTER FUNCTION ghhf_finance.attach_collection_evidence(uuid,uuid,uuid,text,text,text,bytea) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.attach_collection_evidence(uuid,uuid,uuid,text,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_finance.attach_collection_evidence(uuid,uuid,uuid,text,text,text,bytea) TO app_role;
COMMIT;
