BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL client_min_messages=warning;
DO $$ BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN RAISE EXCEPTION 'Unexpected database'; END IF;
END $$;
GRANT SELECT(report_id) ON public.employee_work_report_evidence TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_work_report_evidence(uuid,uuid) RETURNS TABLE(report_id public.employee_work_report_evidence.report_id%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.report_id FROM public.employee_work_report_evidence t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.employee_work_report_evidence(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_work_report_evidence(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_work_report_evidence(uuid,uuid) TO app_role;
GRANT SELECT(id,enabled) ON public.internal_broadcast_control TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.internal_broadcast_control(uuid,uuid) RETURNS TABLE(id public.internal_broadcast_control.id%TYPE,enabled public.internal_broadcast_control.enabled%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.enabled FROM public.internal_broadcast_control t WHERE t.id=1 AND EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.internal_broadcast_control(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.internal_broadcast_control(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.internal_broadcast_control(uuid,uuid) TO app_role;
COMMIT;
