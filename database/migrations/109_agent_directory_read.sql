BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='10s';
DO $guard$
BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN
   RAISE EXCEPTION 'Wrong database';
 END IF;
END $guard$;
CREATE FUNCTION ghhf_auth.agent_directory(actor uuid,sid uuid)
RETURNS SETOF public.agent_member_directory LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $body$
 SELECT d.* FROM ghhf_auth.session_actor($1,$2) a
 JOIN public.agent_member_directory d ON
 (d.registered_via_agent_id=a.id OR d.parent_agent_id=a.id OR
  (a.role_code='SUB_AGENT' AND d.registered_via_sub_agent_id=a.id AND
   d.registered_via_agent_id=(SELECT ap.parent_agent_id FROM public.agent_profiles ap WHERE ap.user_id=a.id)))
 WHERE a.id=$1 AND a.role_code IN ('AGENT','SUB_AGENT')
$body$;
REVOKE ALL ON FUNCTION ghhf_auth.agent_directory(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_auth.agent_directory(uuid,uuid) TO app_role;
COMMIT;
