BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN RAISE EXCEPTION 'Unexpected database'; END IF;
END $$;
GRANT SELECT(id,campaign_id,amount,financial_transaction_id,created_at) ON public.yojana_allocations TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.yojana_allocations(uuid,uuid) RETURNS TABLE(id uuid,campaign_id uuid,amount numeric,financial_transaction_id uuid,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT y.id,y.campaign_id,y.amount,y.financial_transaction_id,y.created_at FROM public.yojana_allocations y
 WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.yojana_allocations(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.yojana_allocations(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.yojana_allocations(uuid,uuid) TO app_role;
COMMIT;
