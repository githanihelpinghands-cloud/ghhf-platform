BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN RAISE EXCEPTION 'Unexpected database'; END IF;
END $$;
GRANT SELECT(claim_id) ON public.benefit_evidence TO ghhf_dashboard_reader;
GRANT SELECT ON public.his_claim_history TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.benefit_evidence(uuid,uuid) RETURNS TABLE(claim_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT e.claim_id FROM public.benefit_evidence e
 WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
CREATE FUNCTION ghhf_workspace.his_claim_history(uuid,uuid) RETURNS SETOF public.his_claim_history
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT h.* FROM public.his_claim_history h
 WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.benefit_evidence(uuid,uuid) OWNER TO ghhf_dashboard_reader;
ALTER FUNCTION ghhf_workspace.his_claim_history(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.benefit_evidence(uuid,uuid),ghhf_workspace.his_claim_history(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.benefit_evidence(uuid,uuid),ghhf_workspace.his_claim_history(uuid,uuid) TO app_role;
COMMIT;
