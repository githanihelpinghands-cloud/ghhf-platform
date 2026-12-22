DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

GRANT UPDATE (status,verified_by,verified_at,approved_by,approved_at,rejected_by,rejected_at,
  review_reason,cheque_cleared_at,updated_at) ON public.financial_collections,public.financial_donations TO ghhf_finance_owner;
GRANT SELECT (full_name) ON public.users TO ghhf_finance_owner;
GRANT SELECT ON public.feature_flags,public.financial_accounts,public.financial_account_mappings,
  public.agent_account_config TO ghhf_finance_owner;
GRANT SELECT (collection_id,donation_id,evidence_kind) ON public.financial_evidence TO ghhf_finance_owner;
GRANT SELECT,INSERT ON public.financial_transactions,public.financial_journals,public.financial_journal_lines TO ghhf_finance_owner;
GRANT UPDATE (status,posted_at) ON public.financial_journals TO ghhf_finance_owner;
GRANT INSERT ON public.financial_receipts,public.financial_review_history TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.review_record(actor uuid, session_id uuid, kind text, record_id uuid,
                                           action text, reason text, cheque_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $function$
DECLARE
  actor_role text;
  record_kind text;
  permission text;
  payment record;
  next_status text;
  updated record;
  accounting record;
  mapping record;
  actual_credit uuid;
  actual_debit uuid;
  campaign_fund text;
  collector_role text;
  collector_active boolean;
  transaction_id uuid;
  journal_id uuid;
  journal_reference text;
  approval_time timestamptz := statement_timestamp();
BEGIN
  IF kind IS NULL OR kind NOT IN ('collections','donations') OR action IS NULL OR action NOT IN ('verify','approve','reject') THEN
    RAISE EXCEPTION 'Invalid financial review operation' USING ERRCODE='22023';
  END IF;
  record_kind := CASE WHEN kind='collections' THEN 'COLLECTION' ELSE 'DONATION' END;
  permission := 'finance.' || lower(record_kind) || '.' || action;
  SELECT a.role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id) a;
  IF actor_role IS NULL OR (
    actor_role<>'ADMIN' AND (
      actor_role NOT IN ('EMPLOYEE','SUB_ADMIN') OR NOT EXISTS (
        SELECT FROM public.user_permissions p WHERE p.user_id=actor AND
          (p.permission_code=permission OR
           (action IN ('verify','approve') AND p.permission_code='finance.transactions.' || action))
      )
    )
  ) THEN
    RAISE EXCEPTION 'An active authorized financial reviewer is required' USING ERRCODE='42501';
  END IF;
  IF kind='collections' THEN
    SELECT c.reference,c.amount,c.status,c.created_by,c.verified_by,c.payment_method,c.cheque_cleared_at,c.payment_reference,
           c.collector_id,NULL::uuid AS campaign_id,u.full_name::text AS recipient
    INTO payment
    FROM public.financial_collections c LEFT JOIN public.users u ON u.id=c.payer_id
    WHERE c.id=record_id FOR UPDATE OF c;
  ELSE
    SELECT d.reference,d.amount,d.status,d.created_by,d.verified_by,d.payment_method,d.cheque_cleared_at,d.payment_reference,
           NULL::uuid AS collector_id,d.campaign_id,coalesce(d.donor_name,u.full_name)::text AS recipient
    INTO payment
    FROM public.financial_donations d LEFT JOIN public.users u ON u.id=d.donor_user_id
    WHERE d.id=record_id FOR UPDATE OF d;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF action='reject' AND (reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500) THEN
    RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE='22023';
  END IF;
  IF actor=payment.created_by OR (action='approve' AND actor=payment.verified_by) THEN
    RAISE EXCEPTION 'An independent financial reviewer is required' USING ERRCODE='42501';
  END IF;
  IF (action='verify' AND payment.status<>'PENDING') OR (action='approve' AND payment.status<>'VERIFIED')
     OR (action='reject' AND payment.status NOT IN ('PENDING','VERIFIED')) THEN
    RAISE EXCEPTION 'Financial record status changed or cannot be reviewed' USING ERRCODE='23514';
  END IF;
  IF action<>'reject' THEN
    IF nullif(btrim(payment.recipient),'') IS NULL OR NOT EXISTS (
      SELECT FROM public.financial_payment_methods m WHERE m.code=payment.payment_method AND m.active AND m.manual_only
    ) THEN
      RAISE EXCEPTION 'A receipt recipient and active manual payment method are required' USING ERRCODE='23514';
    END IF;
    IF payment.payment_method<>'CASH' AND (
      upper(btrim(coalesce(payment.payment_reference,''))) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$' OR NOT EXISTS (
        SELECT FROM public.financial_reference_registry r WHERE r.namespace='financial-payment'
          AND r.method=payment.payment_method AND r.reference=upper(btrim(payment.payment_reference))
          AND r.source_id=record_id AND r.source_table=CASE WHEN kind='collections' THEN 'financial_collections' ELSE 'financial_donations' END
      )
    ) THEN
      RAISE EXCEPTION 'The normalized payment reference is missing or invalid' USING ERRCODE='23514';
    END IF;
    IF NOT EXISTS (
      SELECT FROM public.financial_evidence e WHERE
        CASE WHEN kind='collections' THEN e.collection_id=record_id ELSE e.donation_id=record_id END
        AND e.evidence_kind=payment.payment_method
    ) OR (payment.payment_method='CHEQUE' AND (
      (action='verify' AND cheque_confirmed IS DISTINCT FROM true) OR
      (action='approve' AND payment.cheque_cleared_at IS NULL) OR NOT EXISTS (
        SELECT FROM public.financial_evidence e WHERE
          CASE WHEN kind='collections' THEN e.collection_id=record_id ELSE e.donation_id=record_id END
          AND e.evidence_kind='CHEQUE_CLEARANCE'
      )
    )) THEN
      RAISE EXCEPTION 'Supporting evidence and applicable verified cheque clearance are required' USING ERRCODE='23514';
    END IF;
  END IF;
  next_status := CASE action WHEN 'verify' THEN 'VERIFIED' WHEN 'approve' THEN 'APPROVED' ELSE 'REJECTED' END;
  IF action='approve' THEN
    IF payment.verified_by IS NULL THEN
      RAISE EXCEPTION 'The independent verification actor is missing' USING ERRCODE='23514';
    END IF;
    SELECT s.internal_finance_enabled,s.live_finance_enabled,s.receipt_prefix INTO accounting
    FROM public.financial_settings s WHERE s.id=1 FOR SHARE;
    IF NOT FOUND OR NOT accounting.internal_finance_enabled OR accounting.live_finance_enabled
       OR NOT EXISTS (SELECT FROM public.feature_flags f WHERE f.code='LIVE_FINANCE' AND NOT f.enabled) THEN
      RAISE EXCEPTION 'Authorized internal financial posting is locked' USING ERRCODE='23514';
    END IF;
    IF payment.campaign_id IS NOT NULL THEN
      SELECT c.fund_classification INTO campaign_fund FROM public.donation_campaigns c WHERE c.id=payment.campaign_id;
      IF campaign_fund IS NULL THEN RAISE EXCEPTION 'Campaign fund classification is required' USING ERRCODE='23514'; END IF;
    END IF;
    SELECT m.debit_account_id,m.credit_account_id INTO mapping
    FROM public.financial_account_mappings m
    JOIN public.financial_accounts d ON d.id=m.debit_account_id AND d.active
    JOIN public.financial_accounts c ON c.id=m.credit_account_id AND c.active
    WHERE m.record_type=record_kind AND m.category=CASE WHEN payment.campaign_id IS NOT NULL THEN '__CAMPAIGN__' ELSE '__DEFAULT__' END
      AND m.payment_method=payment.payment_method AND m.active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approved posting mapping is unavailable' USING ERRCODE='23514'; END IF;
    actual_debit := mapping.debit_account_id;
    actual_credit := mapping.credit_account_id;
    IF campaign_fund='RESTRICTED' THEN
      SELECT a.id INTO actual_credit FROM public.financial_accounts a WHERE a.code='2002' AND a.account_type='LIABILITY' AND a.active;
    END IF;
    IF kind='collections' AND payment.payment_method='CASH' THEN
      SELECT u.role_code,u.active INTO collector_role,collector_active FROM public.users u WHERE u.id=payment.collector_id;
      IF collector_role='SUB_AGENT' OR (collector_role='AGENT' AND NOT collector_active) THEN
        RAISE EXCEPTION 'Cash collection requires an eligible collector' USING ERRCODE='23514';
      END IF;
      IF collector_role='AGENT' THEN
        SELECT a.id INTO actual_debit FROM public.agent_account_config q
        JOIN public.financial_accounts a ON a.id=q.receivable_id AND a.active AND a.account_type='AGENT_RECEIVABLE'
        WHERE q.id=1;
      END IF;
    END IF;
    IF actual_credit IS NULL OR actual_debit IS NULL OR actual_credit=actual_debit THEN
      RAISE EXCEPTION 'Approved posting accounts are unavailable' USING ERRCODE='23514';
    END IF;
    INSERT INTO public.financial_transactions(transaction_identifier,record_type,collection_id,donation_id,
      amount,status,posting_actor,posted_at)
    VALUES(left(record_kind,3) || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
      record_kind,CASE WHEN kind='collections' THEN record_id END,CASE WHEN kind='donations' THEN record_id END,
      payment.amount,'POSTED',actor,approval_time) RETURNING id INTO transaction_id;
    journal_reference := 'JRN-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
    INSERT INTO public.financial_journals(journal_identifier,transaction_id,posting_date,accounting_classification,status,posting_actor)
    VALUES(journal_reference,transaction_id,current_date,record_kind || '_APPROVAL','DRAFT',actor) RETURNING id INTO journal_id;
    INSERT INTO public.financial_journal_lines(journal_id,account_id,side,amount,line_memo)
    VALUES(journal_id,actual_debit,'DEBIT',payment.amount,payment.reference || ' approved posting'),
          (journal_id,actual_credit,'CREDIT',payment.amount,payment.reference || ' approved posting');
    UPDATE public.financial_journals j SET status='POSTED',posted_at=approval_time WHERE j.id=journal_id;
    INSERT INTO public.financial_receipts(receipt_number,transaction_id,recipient_name,amount,payment_method,transaction_date,approval_date)
    VALUES(accounting.receipt_prefix || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
      transaction_id,payment.recipient,payment.amount,payment.payment_method,current_date,approval_time);
  END IF;

  IF kind='collections' THEN
    UPDATE public.financial_collections c SET status=next_status,updated_at=approval_time,
      verified_by=CASE WHEN action='verify' THEN actor ELSE c.verified_by END,
      verified_at=CASE WHEN action='verify' THEN approval_time ELSE c.verified_at END,
      approved_by=CASE WHEN action='approve' THEN actor ELSE c.approved_by END,
      approved_at=CASE WHEN action='approve' THEN approval_time ELSE c.approved_at END,
      rejected_by=CASE WHEN action='reject' THEN actor ELSE c.rejected_by END,
      rejected_at=CASE WHEN action='reject' THEN approval_time ELSE c.rejected_at END,
      review_reason=CASE WHEN action='reject' THEN btrim(reason) END,
      cheque_cleared_at=CASE WHEN action='verify' AND payment.payment_method='CHEQUE' THEN approval_time ELSE c.cheque_cleared_at END
    WHERE c.id=record_id RETURNING c.id,c.reference,c.status,c.review_reason,c.updated_at INTO updated;
  ELSE
    UPDATE public.financial_donations d SET status=next_status,updated_at=approval_time,
      verified_by=CASE WHEN action='verify' THEN actor ELSE d.verified_by END,
      verified_at=CASE WHEN action='verify' THEN approval_time ELSE d.verified_at END,
      approved_by=CASE WHEN action='approve' THEN actor ELSE d.approved_by END,
      approved_at=CASE WHEN action='approve' THEN approval_time ELSE d.approved_at END,
      rejected_by=CASE WHEN action='reject' THEN actor ELSE d.rejected_by END,
      rejected_at=CASE WHEN action='reject' THEN approval_time ELSE d.rejected_at END,
      review_reason=CASE WHEN action='reject' THEN btrim(reason) END,
      cheque_cleared_at=CASE WHEN action='verify' AND payment.payment_method='CHEQUE' THEN approval_time ELSE d.cheque_cleared_at END
    WHERE d.id=record_id RETURNING d.id,d.reference,d.status,d.review_reason,d.updated_at INTO updated;
  END IF;
  INSERT INTO public.financial_review_history(record_type,record_id,action,actor_id,reason)
  VALUES(record_kind,record_id,upper(action),actor,reason);
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,upper(kind) || '_' || upper(action),kind,record_id::text,jsonb_build_object('reason',reason));
  RETURN to_jsonb(updated) || jsonb_strip_nulls(jsonb_build_object('transaction_id',transaction_id,'journal_id',journal_id));
END
$function$;
ALTER FUNCTION ghhf_finance.review_record(uuid,uuid,text,uuid,text,text,boolean) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.review_record(uuid,uuid,text,uuid,text,text,boolean) FROM PUBLIC;
