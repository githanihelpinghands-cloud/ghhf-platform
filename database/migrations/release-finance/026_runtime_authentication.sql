DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;

DO $owner$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'ghhf_auth_owner') THEN
    CREATE ROLE ghhf_auth_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
  IF EXISTS (
    SELECT FROM pg_catalog.pg_roles r
    WHERE r.rolname = 'ghhf_auth_owner' AND (
      r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
      OR EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid OR m.roleid = r.oid)
    )
  ) THEN
    RAISE EXCEPTION 'Authentication owner must be a protected standalone role';
  END IF;
END
$owner$;

CREATE SCHEMA ghhf_auth AUTHORIZATION ghhf_auth_owner;
REVOKE ALL ON SCHEMA ghhf_auth FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ghhf_auth_owner;
GRANT SELECT (id,full_name,email,role_code,active,password_hash),
      UPDATE (password_hash,updated_at) ON public.users TO ghhf_auth_owner;
GRANT SELECT (id,user_id,expires_at,revoked_at),
      INSERT (user_id,expires_at), UPDATE (revoked_at) ON public.sessions TO ghhf_auth_owner;
GRANT INSERT (actor_id,action,metadata) ON public.audit_logs TO ghhf_auth_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_auth_owner;

CREATE FUNCTION ghhf_auth.login(login_email text, supplied_password text)
RETURNS TABLE (id uuid, full_name varchar, email varchar, role_code varchar, session_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
DECLARE
  account record;
  candidate text;
  new_session uuid;
BEGIN
  IF login_email IS NULL OR supplied_password IS NULL OR length(login_email) > 254
     OR length(supplied_password) > 128 THEN
    RETURN;
  END IF;
  SELECT u.id,u.full_name,u.email,u.role_code,u.password_hash INTO account
  FROM public.users u WHERE lower(u.email) = lower(btrim(login_email)) AND u.active FOR SHARE;
  -- pgcrypto's bcrypt implementation uses the 2a marker. bcryptjs stores 2b.
  IF FOUND AND account.password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' THEN
    candidate := '$2a$' || substr(account.password_hash,5);
  END IF;
  IF candidate IS NULL OR public.crypt(supplied_password, candidate) IS DISTINCT FROM candidate THEN
    INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES(NULL,'LOGIN_FAILED','{}');
    RETURN;
  END IF;
  INSERT INTO public.sessions(user_id,expires_at)
  VALUES(account.id,statement_timestamp()+interval '8 hours') RETURNING sessions.id INTO new_session;
  INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES(account.id,'LOGIN_SUCCESS','{}');
  RETURN QUERY SELECT account.id,account.full_name,account.email,account.role_code,new_session;
END
$function$;

CREATE FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid)
RETURNS TABLE (id uuid, full_name varchar, email varchar, role_code varchar)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $function$
  SELECT u.id,u.full_name,u.email,u.role_code
  FROM public.sessions s JOIN public.users u ON u.id=s.user_id
  WHERE s.id=$2 AND u.id=$1 AND u.active AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
$function$;

CREATE FUNCTION ghhf_auth.logout(actor_id uuid, session_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
BEGIN
  UPDATE public.sessions s SET revoked_at=statement_timestamp()
  WHERE s.id=$2 AND s.user_id=$1 AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp();
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES($1,'LOGOUT','{}');
  RETURN true;
END
$function$;

CREATE FUNCTION ghhf_auth.change_password(actor_id uuid, session_id uuid, current_password text, new_password text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $function$
DECLARE
  candidate text;
BEGIN
  IF new_password IS NULL OR char_length(new_password)<12 OR octet_length(new_password)>72
     OR new_password !~ '[A-Z]' OR new_password !~ '[a-z]' OR new_password !~ '[0-9]' THEN
    RETURN 'POLICY';
  END IF;
  SELECT '$2a$' || substr(u.password_hash,5) INTO candidate
  FROM public.users u WHERE u.id=$1 AND u.active
    AND u.password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
  FOR UPDATE;
  IF candidate IS NULL OR NOT EXISTS (SELECT FROM ghhf_auth.session_actor($1,$2))
     OR current_password IS NULL OR length(current_password)>128
     OR public.crypt(current_password,candidate) IS DISTINCT FROM candidate THEN
    RETURN 'DENIED';
  END IF;
  IF public.crypt(new_password,candidate)=candidate THEN RETURN 'REUSED'; END IF;
  UPDATE public.users u SET password_hash=public.crypt(new_password,public.gen_salt('bf',12)),
      updated_at=statement_timestamp() WHERE u.id=$1;
  UPDATE public.sessions s SET revoked_at=statement_timestamp()
  WHERE s.user_id=$1 AND s.id<>$2 AND s.revoked_at IS NULL;
  INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES($1,'PASSWORD_CHANGED','{}');
  RETURN 'CHANGED';
END
$function$;

ALTER FUNCTION ghhf_auth.login(text,text) OWNER TO ghhf_auth_owner;
ALTER FUNCTION ghhf_auth.session_actor(uuid,uuid) OWNER TO ghhf_auth_owner;
ALTER FUNCTION ghhf_auth.logout(uuid,uuid) OWNER TO ghhf_auth_owner;
ALTER FUNCTION ghhf_auth.change_password(uuid,uuid,text,text) OWNER TO ghhf_auth_owner;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ghhf_auth FROM PUBLIC;
