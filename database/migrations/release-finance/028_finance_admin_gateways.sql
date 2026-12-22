DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true)
     OR EXISTS (SELECT FROM public.feature_flags WHERE enabled)
     OR NOT EXISTS (SELECT FROM public.financial_settings
                     WHERE id=1 AND NOT internal_finance_enabled AND NOT live_finance_enabled) THEN
    RAISE EXCEPTION 'A verified, locked release database is required';
  END IF;
END
$guard$;

CREATE TABLE public.campaign_classification_history (
  campaign_id uuid PRIMARY KEY REFERENCES public.donation_campaigns(id),
  classification text NOT NULL CHECK (classification IN ('RESTRICTED','UNRESTRICTED')),
  actor_id uuid NOT NULL REFERENCES public.users(id),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  classified_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
REVOKE ALL ON public.campaign_classification_history FROM PUBLIC;
GRANT UPDATE (fund_classification) ON public.donation_campaigns TO ghhf_finance_owner;
GRANT INSERT ON public.campaign_classification_history TO ghhf_finance_owner;

CREATE OR REPLACE FUNCTION public.finance_campaign_classification_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $function$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.fund_classification IS NULL THEN
      RAISE EXCEPTION 'Campaign classification required' USING ERRCODE='23514';
    END IF;
  ELSIF OLD.fund_classification IS DISTINCT FROM NEW.fund_classification AND
     (OLD.fund_classification IS NOT NULL OR NEW.fund_classification IS NULL OR current_user<>'ghhf_finance_owner') THEN
    RAISE EXCEPTION 'Campaign classification can only be assigned through the legacy classification capability'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$function$;

CREATE FUNCTION ghhf_finance.classify_legacy_campaign(actor uuid, session_id uuid, campaign uuid, fund text, reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF fund IS NULL OR fund NOT IN ('RESTRICTED','UNRESTRICTED')
     OR reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Classification and reason are required' USING ERRCODE='22023';
  END IF;
  UPDATE public.donation_campaigns c SET fund_classification=fund
  WHERE c.id=campaign AND c.fund_classification IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.campaign_classification_history(campaign_id,classification,actor_id,reason)
  VALUES(campaign,fund,actor,btrim(reason));
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'CAMPAIGN_LEGACY_CLASSIFIED','DONATION_CAMPAIGN',campaign::text,
    jsonb_build_object('fund_classification',fund,'reason',btrim(reason)));
  RETURN true;
END
$function$;
ALTER FUNCTION ghhf_finance.classify_legacy_campaign(uuid,uuid,uuid,text,text) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.classify_legacy_campaign(uuid,uuid,uuid,text,text) FROM PUBLIC;

GRANT SELECT (code) ON public.permissions TO ghhf_finance_owner;
GRANT SELECT,INSERT,DELETE ON public.user_permissions TO ghhf_finance_owner;
GRANT INSERT ON public.permission_history TO ghhf_finance_owner;
GRANT UPDATE (currency,collection_limit,donation_limit,receipt_prefix,internal_finance_enabled,updated_by,updated_at)
  ON public.financial_settings TO ghhf_finance_owner;

CREATE FUNCTION ghhf_finance.set_employee_permission(
  actor uuid, session_id uuid, employee uuid, permission text, change_reason text, grant_permission boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  changed record;
  action text;
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF grant_permission IS NULL OR change_reason IS NULL OR length(btrim(change_reason)) NOT BETWEEN 1 AND 500
     OR permission IS NULL OR left(permission,8)<>'finance.'
     OR NOT EXISTS (SELECT FROM public.permissions p WHERE p.code=permission)
     OR NOT EXISTS (SELECT FROM public.users u WHERE u.id=employee AND u.role_code='EMPLOYEE'
                    AND (NOT grant_permission OR u.active)) THEN
    RAISE EXCEPTION 'An eligible employee, registered financial permission and reason are required' USING ERRCODE='22023';
  END IF;
  IF grant_permission THEN
    action := 'GRANT';
    INSERT INTO public.user_permissions(user_id,permission_code,granted_by)
    VALUES(employee,permission,actor) ON CONFLICT DO NOTHING
    RETURNING user_id,permission_code,granted_by,granted_at INTO changed;
  ELSE
    action := 'REVOKE';
    DELETE FROM public.user_permissions p WHERE p.user_id=employee AND p.permission_code=permission
    RETURNING user_id,permission_code,granted_by,granted_at INTO changed;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.permission_history(user_id,permission_code,action,changed_by,reason)
  VALUES(employee,permission,action,actor,btrim(change_reason));
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,CASE WHEN grant_permission THEN 'FINANCIAL_PERMISSION_GRANTED' ELSE 'FINANCIAL_PERMISSION_REVOKED' END,
         'user_permission',employee::text,jsonb_build_object('permission_code',permission,'reason',btrim(change_reason)));
  RETURN to_jsonb(changed);
END
$function$;
ALTER FUNCTION ghhf_finance.set_employee_permission(uuid,uuid,uuid,text,text,boolean) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.set_employee_permission(uuid,uuid,uuid,text,text,boolean) FROM PUBLIC;

CREATE FUNCTION ghhf_finance.update_settings(
  actor uuid, session_id uuid, new_currency text, collection_cap numeric, donation_cap numeric,
  new_prefix text, disable_internal boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF (new_currency IS NOT NULL AND new_currency !~ '^[A-Z]{3}$')
     OR (new_prefix IS NOT NULL AND new_prefix !~ '^[A-Z0-9-]{1,20}$')
     OR (collection_cap IS NOT NULL AND (collection_cap<=0 OR collection_cap>=1e12 OR scale(collection_cap)>2))
     OR (donation_cap IS NOT NULL AND (donation_cap<=0 OR donation_cap>=1e12 OR scale(donation_cap)>2))
     OR disable_internal IS NULL THEN
    RAISE EXCEPTION 'Invalid financial settings' USING ERRCODE='22023';
  END IF;
  IF num_nonnulls(new_currency,collection_cap,donation_cap,new_prefix)=0 AND NOT disable_internal THEN RETURN; END IF;
  UPDATE public.financial_settings s SET
    currency=coalesce(new_currency,s.currency),
    collection_limit=coalesce(collection_cap,s.collection_limit),
    donation_limit=coalesce(donation_cap,s.donation_limit),
    receipt_prefix=coalesce(new_prefix,s.receipt_prefix),
    internal_finance_enabled=CASE WHEN disable_internal THEN false ELSE s.internal_finance_enabled END,
    updated_by=actor,updated_at=statement_timestamp()
  WHERE s.id=1;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'FINANCIAL_SETTINGS_UPDATED','financial_settings','1',
    jsonb_strip_nulls(jsonb_build_object('currency',new_currency,'collection_limit',collection_cap,
      'donation_limit',donation_cap,'receipt_prefix',new_prefix,'internal_finance_disabled',nullif(disable_internal,false))));
END
$function$;
ALTER FUNCTION ghhf_finance.update_settings(uuid,uuid,text,numeric,numeric,text,boolean) OWNER TO ghhf_finance_owner;
REVOKE ALL ON FUNCTION ghhf_finance.update_settings(uuid,uuid,text,numeric,numeric,text,boolean) FROM PUBLIC;
