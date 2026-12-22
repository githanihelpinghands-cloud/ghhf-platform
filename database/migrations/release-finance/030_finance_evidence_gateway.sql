DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

GRANT INSERT ON public.financial_evidence TO ghhf_finance_owner;
GRANT SELECT (id,original_name,mime_type,file_size,sha256,created_at) ON public.financial_evidence TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.attach_evidence(actor uuid, session_id uuid, kind text, record_id uuid,
                                            file_name text, media_type text, evidence_type text, content_bytes bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  actor_role text;
  parent record;
  checked_type text;
  evidence record;
  digest_hex text;
BEGIN
  SELECT a.role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id) a;
  IF actor_role IS NULL OR (actor_role<>'ADMIN' AND NOT EXISTS (
    SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code='finance.evidence.submit'
  )) THEN
    RAISE EXCEPTION 'An active evidence submitter is required' USING ERRCODE='42501';
  END IF;
  IF kind='collections' THEN
    SELECT c.status,c.payment_method,c.created_by AS creator,c.collector_id AS participant,c.payer_id AS recipient
      INTO parent FROM public.financial_collections c WHERE c.id=record_id FOR UPDATE;
  ELSIF kind='donations' THEN
    SELECT d.status,d.payment_method,d.created_by AS creator,d.donor_user_id AS participant,NULL::uuid AS recipient
      INTO parent FROM public.financial_donations d WHERE d.id=record_id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Invalid record type' USING ERRCODE='22023';
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF actor_role IN ('AGENT','SUB_AGENT','MEMBER') AND
     actor IS DISTINCT FROM parent.creator AND actor IS DISTINCT FROM parent.participant AND actor IS DISTINCT FROM parent.recipient THEN
    RAISE EXCEPTION 'The evidence record is outside your scope' USING ERRCODE='42501';
  END IF;
  IF parent.status<>'PENDING' THEN
    RAISE EXCEPTION 'Evidence can only be attached to a pending record' USING ERRCODE='23514';
  END IF;
  checked_type := coalesce(evidence_type,parent.payment_method);
  IF checked_type IS NULL OR (checked_type<>parent.payment_method AND
    NOT (parent.payment_method='CHEQUE' AND checked_type='CHEQUE_CLEARANCE')) THEN
    RAISE EXCEPTION 'Evidence type must match the payment method' USING ERRCODE='22023';
  END IF;
  IF file_name IS NULL OR length(btrim(file_name)) NOT BETWEEN 1 AND 255 OR file_name ~ '[[:cntrl:]/\\]'
     OR content_bytes IS NULL OR octet_length(content_bytes) NOT BETWEEN 1 AND 5242880
     OR NOT coalesce(CASE media_type
       WHEN 'application/pdf' THEN substring(content_bytes FROM 1 FOR 5)=decode('255044462d','hex')
       WHEN 'image/png' THEN substring(content_bytes FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex')
       WHEN 'image/jpeg' THEN substring(content_bytes FROM 1 FOR 3)=decode('ffd8ff','hex')
       ELSE false END,false) THEN
    RAISE EXCEPTION 'Invalid evidence filename or file signature' USING ERRCODE='22023';
  END IF;
  digest_hex := encode(public.digest(content_bytes,'sha256'),'hex');
  INSERT INTO public.financial_evidence(entity_type,collection_id,donation_id,original_name,mime_type,
    file_data,file_size,sha256,uploaded_by,evidence_kind)
  VALUES(CASE WHEN kind='collections' THEN 'COLLECTION' ELSE 'DONATION' END,
    CASE WHEN kind='collections' THEN record_id END,CASE WHEN kind='donations' THEN record_id END,
    btrim(file_name),media_type,content_bytes,octet_length(content_bytes),digest_hex,actor,checked_type)
  RETURNING id,original_name,mime_type,file_size,sha256,created_at INTO evidence;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'FINANCIAL_EVIDENCE_UPLOADED',kind,record_id::text,jsonb_build_object('evidence_id',evidence.id,'sha256',digest_hex));
  RETURN to_jsonb(evidence);
END
$function$;
ALTER FUNCTION ghhf_finance.attach_evidence(uuid,uuid,text,uuid,text,text,text,bytea) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.attach_evidence(uuid,uuid,text,uuid,text,text,text,bytea) FROM PUBLIC;
