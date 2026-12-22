BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF NOT ((current_database()='ghhf_v2' AND (SELECT system_identifier FROM pg_control_system())=7714321797809405991)
 OR (current_database()='m28_submit_qa' AND (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 AND current_setting('ghhf.qa_cluster',true) IS NOT DISTINCT FROM (SELECT system_identifier::text FROM pg_control_system()))) THEN RAISE EXCEPTION 'Wrong database'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='ghhf_finance_owner' AND NOT (rolsuper OR rolcanlogin OR rolbypassrls OR rolcreaterole))
 OR pg_has_role('app_role','ghhf_finance_owner','MEMBER') THEN RAISE EXCEPTION 'Unsafe gateway owner'; END IF;
END $guard$;
GRANT USAGE ON SCHEMA ghhf_finance TO app_role;
GRANT EXECUTE ON FUNCTION ghhf_auth.agent_directory(uuid,uuid),public.is_collection_image(text,bytea) TO ghhf_finance_owner;
GRANT SELECT(user_id,parent_agent_id) ON public.agent_profiles TO ghhf_finance_owner;
GRANT SELECT(user_id,document_type,status,mime_type,file_data) ON public.member_kyc_documents TO ghhf_finance_owner;
GRANT INSERT(collection_id,uploaded_by,mime_type,file_data,sha256) ON public.agent_collection_photo_intake TO ghhf_finance_owner;
GRANT UPDATE(response_status,response_body) ON public.financial_idempotency TO ghhf_finance_owner;
CREATE FUNCTION ghhf_finance.submit_agent_collection(actor uuid,sid uuid,k text,b jsonb)
RETURNS TABLE(body jsonb,replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $fn$
DECLARE
 r text; parent uuid; payer uuid:=(b->>'payer')::uuid; meth text:=b->>'method';
 ref text:=nullif(btrim(b->>'reference'),''); paid timestamptz:=(b->>'paid')::timestamptz;
 v numeric:=(b->>'amount')::numeric; cfg record; prior record; item record;
 h text:=encode(sha256(convert_to(b::text,'UTF8')),'hex');
 ev bytea:=decode(b->>'evidence','base64'); pic bytea:=decode(b->>'photo','base64');
 mime text:=b->>'mime'; op constant text:='agent.collections.submit';
BEGIN
 SELECT a.role_code INTO r FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code IN ('AGENT','SUB_AGENT');
 IF r IS NULL THEN RAISE EXCEPTION 'Collector session required' USING ERRCODE='42501'; END IF;
 IF k IS NULL OR length(k) NOT BETWEEN 8 AND 128 OR b IS NULL THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 INSERT INTO public.financial_idempotency(actor_id,idempotency_key,operation,request_hash) VALUES(actor,k,op,h)
 ON CONFLICT(actor_id,idempotency_key) DO NOTHING;
 IF NOT FOUND THEN
   SELECT * INTO prior FROM public.financial_idempotency WHERE actor_id=actor AND idempotency_key=k;
   IF prior.operation IS DISTINCT FROM op OR prior.request_hash IS DISTINCT FROM h OR prior.response_status IS DISTINCT FROM 201 OR prior.response_body IS NULL THEN
    RAISE EXCEPTION 'Idempotency conflict' USING ERRCODE='P4090'; END IF;
   RETURN QUERY SELECT prior.response_body,true; RETURN;
 END IF;
 SELECT ap.parent_agent_id INTO parent FROM public.agent_profiles ap WHERE ap.user_id=actor;
 IF NOT FOUND OR (r='SUB_AGENT' AND NOT EXISTS(SELECT FROM public.users u WHERE u.id=parent AND u.active AND u.role_code='AGENT')) THEN RAISE EXCEPTION 'Collector profile required' USING ERRCODE='42501'; END IF;
 IF payer IS NOT NULL AND NOT EXISTS(
 SELECT FROM ghhf_auth.agent_directory(actor,sid) d JOIN public.users u ON u.id=d.member_id
 JOIN public.agent_profiles ap ON ap.user_id=coalesce(d.registered_via_sub_agent_id,d.registered_via_agent_id)
 WHERE u.id=payer AND u.active AND u.role_code='MEMBER' AND (ap.user_id=actor OR (r='AGENT' AND ap.parent_agent_id=actor))
 ) THEN RAISE EXCEPTION 'Payer outside scope' USING ERRCODE='42501'; END IF;
 SELECT currency,collection_limit INTO cfg FROM public.financial_settings WHERE id=1 AND internal_finance_enabled;
 IF NOT FOUND OR meth IS NULL OR meth NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED') OR NOT EXISTS(SELECT FROM public.financial_payment_methods WHERE code=meth AND active AND manual_only) THEN RAISE EXCEPTION 'Manual finance unavailable' USING ERRCODE='P4091'; END IF;
 IF v IS NULL OR v<=0 OR v>cfg.collection_limit OR scale(v)>2 OR paid IS NULL OR NOT isfinite(paid) OR paid>clock_timestamp()
 OR nullif(btrim(b->>'category'),'') IS NULL OR length(b->>'category')>80 OR length(b->>'description')>2000
 OR (payer IS NULL AND (nullif(btrim(b->>'external'),'') IS NULL OR length(b->>'external')>150))
 OR (meth<>'CASH' AND ref IS NULL) OR upper(ref) !~ '^[A-Z0-9][A-Z0-9 ._/-]{0,119}$'
 THEN RAISE EXCEPTION 'Invalid submission' USING ERRCODE='22023'; END IF;
 IF ev IS NULL OR length(ev) NOT BETWEEN 1 AND 2625000 OR nullif(btrim(b->>'name'),'') IS NULL OR length(b->>'name')>255
 OR NOT coalesce((mime='application/pdf' AND substring(ev FROM 1 FOR 5)=decode('255044462d','hex')) OR (mime IN ('image/jpeg','image/png') AND public.is_collection_image(mime,ev)),false)
 OR (pic IS NOT NULL AND (length(pic)>2625000 OR public.is_collection_image(b->>'photoMime',pic) IS NOT TRUE))
 THEN RAISE EXCEPTION 'Invalid evidence' USING ERRCODE='22023'; END IF;
 IF pic IS NULL AND NOT EXISTS(SELECT FROM public.member_kyc_documents m WHERE m.user_id=payer AND m.document_type='PHOTOGRAPH' AND m.status='APPROVED' AND public.is_collection_image(m.mime_type,m.file_data)) THEN RAISE EXCEPTION 'Payer photograph required' USING ERRCODE='P4001'; END IF;
 PERFORM set_config('r11.session',sid::text,true);
 INSERT INTO public.financial_collections(reference,collector_id,payer_id,donor_name,amount,currency,category,payment_method,payment_reference,collected_at,description,created_by,status)
 VALUES('COL-'||upper(left(replace(gen_random_uuid()::text,'-',''),20)),actor,payer,CASE WHEN payer IS NULL THEN b->>'external' END,v,cfg.currency,b->>'category',meth,ref,paid,b->>'description',actor,'PENDING')
 RETURNING id,reference,status,amount::text,currency INTO item;
 INSERT INTO public.financial_evidence(entity_type,collection_id,original_name,mime_type,file_data,file_size,sha256,uploaded_by,evidence_kind)
 VALUES('COLLECTION',item.id,b->>'name',mime,ev,length(ev),encode(sha256(ev),'hex'),actor,meth);
 IF pic IS NOT NULL THEN
 INSERT INTO public.agent_collection_photo_intake(collection_id,uploaded_by,mime_type,file_data,sha256)
 VALUES(item.id,actor,b->>'photoMime',pic,encode(sha256(pic),'hex')); END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES(actor,'COLLECTIONS_CREATED','collections',item.id,jsonb_build_object('parent_agent_id',parent,'source','agent_submission'));
 UPDATE public.financial_idempotency SET response_status=201,response_body=to_jsonb(item) WHERE actor_id=actor AND idempotency_key=k;
 RETURN QUERY SELECT to_jsonb(item),false;
END $fn$;
ALTER FUNCTION ghhf_finance.submit_agent_collection(uuid,uuid,text,jsonb) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.submit_agent_collection(uuid,uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_finance.submit_agent_collection(uuid,uuid,text,jsonb) TO app_role;
COMMIT;

