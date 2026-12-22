BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='10s';
DO $guard$
BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN
   RAISE EXCEPTION 'Wrong database';
 END IF;
END $guard$;
CREATE FUNCTION ghhf_auth.admin_profile_fund_balance(actor uuid,sid uuid,subject_id uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $body$
 SELECT (SELECT coalesce(sum(CASE WHEN t.direction='CREDIT' THEN t.amount ELSE -t.amount END),0)
         FROM public.agent_fund_transactions AS t WHERE t.agent_id=subject_id)
 FROM ghhf_auth.session_actor(actor,sid) AS a
 WHERE a.id=actor AND a.role_code='ADMIN'
$body$;
REVOKE ALL ON FUNCTION ghhf_auth.admin_profile_fund_balance(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_auth.admin_profile_fund_balance(uuid,uuid,uuid) TO app_role;
COMMIT;
