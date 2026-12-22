DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_roles WHERE rolname='ghhf_workspace_owner') THEN
    CREATE ROLE ghhf_workspace_owner NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS(SELECT FROM pg_catalog.pg_roles r WHERE r.rolname='ghhf_workspace_owner' AND
    (r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
      OR EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid))) THEN
    RAISE EXCEPTION 'Workspace capability owner must be a protected standalone role';
  END IF;
END
$guard$;

CREATE SCHEMA ghhf_workspace AUTHORIZATION ghhf_workspace_owner;
REVOKE ALL ON SCHEMA ghhf_workspace FROM PUBLIC;
GRANT USAGE ON SCHEMA public,ghhf_auth TO ghhf_workspace_owner;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid),public.qa_fixture_visible(text,uuid,boolean) TO ghhf_workspace_owner;
GRANT SELECT (user_id,permission_code) ON public.user_permissions TO ghhf_workspace_owner;
GRANT SELECT ON public.workspace_records,public.workspace_history TO ghhf_workspace_owner;

CREATE FUNCTION ghhf_workspace.scope(actor uuid,session_id uuid,module_arg text)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog AS $function$
DECLARE
  role_arg text;
BEGIN
  IF module_arg IS NULL OR module_arg NOT IN ('claims','withdrawals','benefits','his-claims','events','event-bookings',
    'event-attendance','complaints','benefit-rules','broadcasts','broadcast-providers','cms','global-settings','user-permissions','activity') THEN
    RAISE EXCEPTION 'Invalid workspace module' USING ERRCODE='22023';
  END IF;
  SELECT role_code INTO role_arg FROM ghhf_auth.session_actor(actor,session_id);
  IF role_arg='ADMIN' THEN RETURN 'ALL'; END IF;
  IF role_arg IN ('MEMBER','AGENT','SUB_AGENT','EMPLOYEE','SUB_ADMIN') AND
    module_arg IN ('claims','withdrawals','benefits','his-claims','event-bookings') THEN RETURN 'OWN'; END IF;
  IF role_arg IN ('SUB_ADMIN','EMPLOYEE') AND module_arg NOT IN
    ('benefit-rules','broadcast-providers','cms','global-settings','user-permissions','event-attendance') AND
    EXISTS(SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code='workspace.'||module_arg||'.read')
  THEN RETURN 'ALL'; END IF;
  RAISE EXCEPTION 'Workspace permission required' USING ERRCODE='42501';
END
$function$;
ALTER FUNCTION ghhf_workspace.scope(uuid,uuid,text) OWNER TO ghhf_workspace_owner;
REVOKE ALL ON FUNCTION ghhf_workspace.scope(uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION ghhf_workspace.records(actor uuid,session_id uuid,module_arg text,record_arg uuid,search_arg text,
  status_arg text,limit_arg integer,offset_arg bigint,include_fixtures boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  scope_arg text := ghhf_workspace.scope(actor,session_id,module_arg);
  fixture_allowed boolean;
  result jsonb;
BEGIN
  IF limit_arg IS NULL OR limit_arg NOT BETWEEN 1 AND 100 OR offset_arg IS NULL OR offset_arg<0 OR
    length(search_arg)>200 OR length(status_arg)>20 THEN
    RAISE EXCEPTION 'Invalid workspace page or filter' USING ERRCODE='22023';
  END IF;
  fixture_allowed := include_fixtures IS TRUE AND EXISTS(
    SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN');
  WITH filtered AS (
    SELECT r.* FROM public.workspace_records r
    WHERE r.module_key=module_arg AND (scope_arg='ALL' OR r.owner=actor)
      AND (record_arg IS NULL OR r.id=record_arg)
      AND (search_arg IS NULL OR search_arg='' OR r.title ILIKE '%'||search_arg||'%' OR r.payload::text ILIKE '%'||search_arg||'%')
      AND (status_arg IS NULL OR r.status=status_arg)
      AND public.qa_fixture_visible('workspace',r.id,fixture_allowed)
      AND public.qa_fixture_visible('withdrawal',r.id,fixture_allowed)
  )
  SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM (
      SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT limit_arg OFFSET offset_arg
    ) p),'[]'::jsonb))
  INTO result;
  RETURN result;
END
$function$;

CREATE FUNCTION ghhf_workspace.history(actor uuid,session_id uuid,module_arg text,record_arg uuid,include_fixtures boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $function$
DECLARE
  result jsonb;
BEGIN
  IF record_arg IS NULL OR (ghhf_workspace.records(actor,session_id,module_arg,record_arg,NULL,NULL,1,0,include_fixtures)->>'total')::integer<>1
  THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.created_at,h.id),'[]'::jsonb) INTO result
  FROM public.workspace_history h WHERE h.record_id=record_arg AND h.module_key=module_arg;
  RETURN result;
END
$function$;

ALTER FUNCTION ghhf_workspace.records(uuid,uuid,text,uuid,text,text,integer,bigint,boolean) OWNER TO ghhf_workspace_owner;
ALTER FUNCTION ghhf_workspace.history(uuid,uuid,text,uuid,boolean) OWNER TO ghhf_workspace_owner;
REVOKE ALL ON FUNCTION ghhf_workspace.records(uuid,uuid,text,uuid,text,text,integer,bigint,boolean),
  ghhf_workspace.history(uuid,uuid,text,uuid,boolean) FROM PUBLIC;
