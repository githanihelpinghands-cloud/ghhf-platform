GRANT ghhf_owner,ghhf_workspace_owner,ghhf_dashboard_reader TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA ghhf_workspace TO ghhf_dashboard_reader;
-- Migration 133 definition unchanged; only transaction wrapper and local target guard adapted.
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
DO $guard$ BEGIN
 IF current_database()<>'ghhf_live' OR session_user='app_role'
 OR NOT EXISTS(SELECT FROM ghhf_deployment.installation WHERE singleton AND release='fresh-20261223')
 THEN RAISE EXCEPTION 'Wrong managed fresh target'; END IF;
END $guard$;
GRANT SELECT(user_id,channel,consented,updated_at) ON public.notification_consents TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.notification_consents(actor uuid,session_id uuid)
RETURNS TABLE(channel text,consented boolean,updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
 SELECT c.channel,c.consented,c.updated_at FROM public.notification_consents c
 JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE c.user_id=a.id
$read$;
ALTER FUNCTION ghhf_workspace.notification_consents(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.notification_consents(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.notification_consents(uuid,uuid) TO app_role;

REVOKE CREATE ON SCHEMA ghhf_workspace FROM ghhf_dashboard_reader;
REVOKE ghhf_owner,ghhf_workspace_owner,ghhf_dashboard_reader FROM CURRENT_USER;
