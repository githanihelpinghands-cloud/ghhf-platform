BEGIN;
SET LOCAL lock_timeout='3s';
CREATE FUNCTION ghhf_auth.sub_admin_history(actor uuid, sid uuid)
RETURNS TABLE(permission_code text, action text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
 SELECT h.permission_code::text,h.action::text,h.created_at::timestamptz
 FROM ghhf_auth.session_actor(actor,sid) AS a
 JOIN public.permission_history AS h ON h.user_id=a.id
 WHERE a.id=actor AND a.role_code='SUB_ADMIN'
 ORDER BY h.created_at DESC LIMIT 50
$$;
REVOKE ALL ON FUNCTION ghhf_auth.sub_admin_history(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_auth.sub_admin_history(uuid,uuid) TO app_role;
COMMIT;
