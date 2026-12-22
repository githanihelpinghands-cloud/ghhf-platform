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
GRANT INSERT(collection_id,payer_id,source_kyc_id,mime_type,file_data,sha256,verified_by) ON public.collection_payer_photos TO ghhf_finance_owner;
CREATE FUNCTION ghhf_finance.verify_collection(actor uuid,sid uuid,cid uuid,cleared boolean,attested boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $verify$
DECLARE c record;
BEGIN
 IF EXISTS(SELECT FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code='ADMIN') THEN
   SELECT id,payer_id,collector_id INTO c FROM public.financial_collections
   WHERE id=cid AND status='PENDING' AND created_by<>actor AND collector_id IS DISTINCT FROM actor FOR UPDATE;
   IF FOUND THEN
     IF attested IS TRUE THEN
       INSERT INTO public.collection_payer_photos(collection_id,payer_id,mime_type,file_data,sha256,verified_by)
       SELECT cid,c.payer_id,i.mime_type,i.file_data,i.sha256,actor
       FROM public.agent_collection_photo_intake i WHERE i.collection_id=cid AND i.uploaded_by=c.collector_id
       ON CONFLICT(collection_id) DO NOTHING;
     END IF;
     INSERT INTO public.collection_payer_photos(collection_id,payer_id,source_kyc_id,mime_type,file_data,sha256,verified_by)
     SELECT cid,c.payer_id,k.id,k.mime_type,k.file_data,k.sha256,actor
     FROM public.member_kyc_documents k WHERE k.user_id=c.payer_id AND k.document_type='PHOTOGRAPH'
       AND k.status='APPROVED' AND public.is_collection_image(k.mime_type,k.file_data)
     ORDER BY k.reviewed_at DESC NULLS LAST,k.created_at DESC LIMIT 1
     ON CONFLICT(collection_id) DO NOTHING;
   END IF;
 END IF;
 RETURN ghhf_finance.review_record(actor,sid,'collections',cid,'verify',NULL,cleared);
END
$verify$;
ALTER FUNCTION ghhf_finance.verify_collection(uuid,uuid,uuid,boolean,boolean) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.verify_collection(uuid,uuid,uuid,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_finance.verify_collection(uuid,uuid,uuid,boolean,boolean) TO app_role;
COMMIT;
