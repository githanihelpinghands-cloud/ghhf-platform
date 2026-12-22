DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

GRANT UPDATE (amount,payer_id,category,payment_method,payment_reference,collected_at,description)
  ON public.financial_collections TO ghhf_finance_owner;
GRANT UPDATE (amount,donor_user_id,donor_name,purpose,payment_method,payment_reference,donated_at,notes)
  ON public.financial_donations TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.change_pending_record(actor uuid, session_id uuid, kind text, record_id uuid, changes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  collection public.financial_collections%ROWTYPE;
  donation public.financial_donations%ROWTYPE;
  result record;
  changed_amount numeric;
  changed_method text;
  changed_reference text;
  prior_status text;
  cap numeric;
  allowed text[];
  cancel_record boolean := changes IS NULL;
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF kind='collections' THEN
    SELECT * INTO collection FROM public.financial_collections c WHERE c.id=record_id FOR UPDATE;
    prior_status := collection.status;
    allowed := ARRAY['amount','payer_id','category','payment_method','payment_reference','collected_at','description'];
  ELSIF kind='donations' THEN
    SELECT * INTO donation FROM public.financial_donations d WHERE d.id=record_id FOR UPDATE;
    prior_status := donation.status;
    allowed := ARRAY['amount','donor_user_id','donor_name','purpose','payment_method','payment_reference','donated_at','notes'];
  ELSE
    RAISE EXCEPTION 'Invalid financial record type' USING ERRCODE='22023';
  END IF;
  IF prior_status IS NULL THEN RETURN NULL; END IF;
  IF prior_status<>'PENDING' THEN
    RAISE EXCEPTION 'Only pending records can be changed' USING ERRCODE='23514';
  END IF;
  IF cancel_record THEN
    IF kind='collections' THEN
      UPDATE public.financial_collections c SET status='CANCELLED',updated_at=statement_timestamp()
      WHERE c.id=record_id RETURNING c.id,c.reference,c.status INTO result;
    ELSE
      UPDATE public.financial_donations d SET status='CANCELLED',updated_at=statement_timestamp()
      WHERE d.id=record_id RETURNING d.id,d.reference,d.status INTO result;
    END IF;
    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
    VALUES(actor,upper(kind) || '_CANCELLED',kind,record_id::text,'{}');
    RETURN to_jsonb(result);
  END IF;
  IF jsonb_typeof(changes)<>'object' OR changes='{}' OR EXISTS (
    SELECT FROM jsonb_object_keys(changes) prop WHERE NOT prop=ANY(allowed)
  ) OR (changes ? 'amount' AND coalesce(changes->>'amount','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$') THEN
    RAISE EXCEPTION 'Unsupported financial changes or invalid exact amount' USING ERRCODE='22023';
  END IF;
  IF changes ?| ARRAY['amount','payment_method','payment_reference','payer_id','donor_name','donor_user_id','collected_at','donated_at']
    AND EXISTS(SELECT FROM public.financial_evidence e WHERE
      CASE WHEN kind='collections' THEN e.collection_id=record_id ELSE e.donation_id=record_id END)
  THEN
    RAISE EXCEPTION 'Payment details cannot change after evidence is attached' USING ERRCODE='23514';
  END IF;
  IF kind='collections' THEN
    collection := jsonb_populate_record(collection, changes);
    IF collection.payer_id IS NULL OR collection.payer_id=collection.collector_id
       OR collection.payer_id=collection.created_by OR nullif(btrim(collection.category),'') IS NULL
       OR collection.collected_at IS NULL OR length(collection.description)>2000 THEN
      RAISE EXCEPTION 'Invalid collection payer or details' USING ERRCODE='22023';
    END IF;
    changed_amount := collection.amount;
    changed_method := collection.payment_method;
    changed_reference := collection.payment_reference;
  ELSE
    donation := jsonb_populate_record(donation, changes);
    IF (donation.donor_user_id IS NULL AND nullif(btrim(donation.donor_name),'') IS NULL)
       OR nullif(btrim(donation.purpose),'') IS NULL OR donation.donated_at IS NULL OR length(donation.notes)>2000 THEN
      RAISE EXCEPTION 'Invalid donation donor or details' USING ERRCODE='22023';
    END IF;
    changed_amount := donation.amount;
    changed_method := donation.payment_method;
    changed_reference := donation.payment_reference;
  END IF;
  SELECT CASE WHEN kind='collections' THEN s.collection_limit ELSE s.donation_limit END INTO STRICT cap
  FROM public.financial_settings s WHERE s.id=1 FOR SHARE;
  IF changed_amount IS NULL OR changed_amount<=0 OR changed_amount>cap
     OR changed_method IS NULL OR changed_method NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED')
     OR NOT EXISTS (SELECT FROM public.financial_payment_methods p WHERE p.code=changed_method AND p.active AND p.manual_only)
     OR (changed_method<>'CASH' AND nullif(btrim(changed_reference),'') IS NULL)
     OR (changed_reference IS NOT NULL AND upper(btrim(changed_reference)) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$') THEN
    RAISE EXCEPTION 'Financial amount, method or reference is invalid' USING ERRCODE='22023';
  END IF;
  IF kind='collections' THEN
    UPDATE public.financial_collections c SET
      amount=collection.amount,payer_id=collection.payer_id,category=collection.category,
      payment_method=collection.payment_method,payment_reference=collection.payment_reference,
      collected_at=collection.collected_at,description=collection.description,updated_at=statement_timestamp()
    WHERE c.id=record_id RETURNING c.id,c.reference,c.status,c.amount,c.currency,c.updated_at INTO result;
  ELSE
    UPDATE public.financial_donations d SET
      amount=donation.amount,donor_user_id=donation.donor_user_id,donor_name=donation.donor_name,
      purpose=donation.purpose,payment_method=donation.payment_method,payment_reference=donation.payment_reference,
      donated_at=donation.donated_at,notes=donation.notes,updated_at=statement_timestamp()
    WHERE d.id=record_id RETURNING d.id,d.reference,d.status,d.amount,d.currency,d.updated_at INTO result;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,upper(kind) || '_UPDATED',kind,record_id::text,
         jsonb_build_object('fields',ARRAY(SELECT jsonb_object_keys(changes))));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$function$;
ALTER FUNCTION ghhf_finance.change_pending_record(uuid,uuid,text,uuid,jsonb) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.change_pending_record(uuid,uuid,text,uuid,jsonb) FROM PUBLIC;
