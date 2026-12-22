BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL client_min_messages=warning;
DO $$ BEGIN
 IF current_database()<>'ghhf_v2' OR (SELECT system_identifier FROM pg_control_system())<>7714321797809405991 THEN RAISE EXCEPTION 'Unexpected database'; END IF;
END $$;
GRANT SELECT(id,attendance_id,uploaded_at,content) ON public.employee_attendance_evidence TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_attendance_evidence(uuid,uuid)
RETURNS TABLE(id public.employee_attendance_evidence.id%TYPE,attendance_id public.employee_attendance_evidence.attendance_id%TYPE,uploaded_at public.employee_attendance_evidence.uploaded_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.attendance_id,t.uploaded_at
 FROM public.employee_attendance_evidence t WHERE t.content IS NOT NULL AND EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.employee_attendance_evidence(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_attendance_evidence(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_attendance_evidence(uuid,uuid) TO app_role;
GRANT SELECT(id,employee_id,calculated_amount,approval_status,created_at) ON public.employee_incentive_records TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.employee_incentive_records(uuid,uuid)
RETURNS TABLE(id public.employee_incentive_records.id%TYPE,employee_id public.employee_incentive_records.employee_id%TYPE,calculated_amount public.employee_incentive_records.calculated_amount%TYPE,approval_status public.employee_incentive_records.approval_status%TYPE,created_at public.employee_incentive_records.created_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.employee_id,t.calculated_amount,t.approval_status,t.created_at
 FROM public.employee_incentive_records t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.employee_incentive_records(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.employee_incentive_records(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.employee_incentive_records(uuid,uuid) TO app_role;
GRANT SELECT(campaign_id,classified_at,actor_id,reason) ON public.campaign_classification_history TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.campaign_classification_history(uuid,uuid)
RETURNS TABLE(campaign_id public.campaign_classification_history.campaign_id%TYPE,classified_at public.campaign_classification_history.classified_at%TYPE,actor_id public.campaign_classification_history.actor_id%TYPE,reason public.campaign_classification_history.reason%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.campaign_id,t.classified_at,t.actor_id,t.reason
 FROM public.campaign_classification_history t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.campaign_classification_history(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.campaign_classification_history(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.campaign_classification_history(uuid,uuid) TO app_role;
GRANT SELECT(campaign_id,user_id,display_count,last_displayed_at) ON public.campaign_popup_history TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.campaign_popup_history(uuid,uuid)
RETURNS TABLE(campaign_id public.campaign_popup_history.campaign_id%TYPE,user_id public.campaign_popup_history.user_id%TYPE,display_count public.campaign_popup_history.display_count%TYPE,last_displayed_at public.campaign_popup_history.last_displayed_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.campaign_id,t.user_id,t.display_count,t.last_displayed_at
 FROM public.campaign_popup_history t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.campaign_popup_history(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.campaign_popup_history(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.campaign_popup_history(uuid,uuid) TO app_role;
GRANT SELECT(setting_key,setting_value,updated_by,updated_at) ON public.broadcast_settings TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.broadcast_settings(uuid,uuid)
RETURNS TABLE(setting_key public.broadcast_settings.setting_key%TYPE,setting_value public.broadcast_settings.setting_value%TYPE,updated_by public.broadcast_settings.updated_by%TYPE,updated_at public.broadcast_settings.updated_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.setting_key,t.setting_value,t.updated_by,t.updated_at
 FROM public.broadcast_settings t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.broadcast_settings(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_settings(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.broadcast_settings(uuid,uuid) TO app_role;
GRANT SELECT(id,campaign_id,channel,scheduled_at,status,attempts,last_error,completed_at,created_at) ON public.broadcast_jobs TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.broadcast_jobs(uuid,uuid)
RETURNS TABLE(id public.broadcast_jobs.id%TYPE,campaign_id public.broadcast_jobs.campaign_id%TYPE,channel public.broadcast_jobs.channel%TYPE,scheduled_at public.broadcast_jobs.scheduled_at%TYPE,status public.broadcast_jobs.status%TYPE,attempts public.broadcast_jobs.attempts%TYPE,last_error public.broadcast_jobs.last_error%TYPE,completed_at public.broadcast_jobs.completed_at%TYPE,created_at public.broadcast_jobs.created_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.campaign_id,t.channel,t.scheduled_at,t.status,t.attempts,t.last_error,t.completed_at,t.created_at
 FROM public.broadcast_jobs t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.broadcast_jobs(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_jobs(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.broadcast_jobs(uuid,uuid) TO app_role;
GRANT SELECT(id,job_id,campaign_id,user_id,channel,status,provider_code,attempt_count,error_message,delivered_at,created_at) ON public.broadcast_deliveries TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.broadcast_deliveries(uuid,uuid)
RETURNS TABLE(id public.broadcast_deliveries.id%TYPE,job_id public.broadcast_deliveries.job_id%TYPE,campaign_id public.broadcast_deliveries.campaign_id%TYPE,user_id public.broadcast_deliveries.user_id%TYPE,channel public.broadcast_deliveries.channel%TYPE,status public.broadcast_deliveries.status%TYPE,provider_code public.broadcast_deliveries.provider_code%TYPE,attempt_count public.broadcast_deliveries.attempt_count%TYPE,error_message public.broadcast_deliveries.error_message%TYPE,delivered_at public.broadcast_deliveries.delivered_at%TYPE,created_at public.broadcast_deliveries.created_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.job_id,t.campaign_id,t.user_id,t.channel,t.status,t.provider_code,t.attempt_count,t.error_message,t.delivered_at,t.created_at
 FROM public.broadcast_deliveries t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.broadcast_deliveries(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_deliveries(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.broadcast_deliveries(uuid,uuid) TO app_role;
GRANT SELECT(id,template_key,version,channel,subject,body,active,created_by,approved_by,approved_at,created_at) ON public.broadcast_message_templates TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.broadcast_message_templates(uuid,uuid)
RETURNS TABLE(id public.broadcast_message_templates.id%TYPE,template_key public.broadcast_message_templates.template_key%TYPE,version public.broadcast_message_templates.version%TYPE,channel public.broadcast_message_templates.channel%TYPE,subject public.broadcast_message_templates.subject%TYPE,body public.broadcast_message_templates.body%TYPE,active public.broadcast_message_templates.active%TYPE,created_by public.broadcast_message_templates.created_by%TYPE,approved_by public.broadcast_message_templates.approved_by%TYPE,approved_at public.broadcast_message_templates.approved_at%TYPE,created_at public.broadcast_message_templates.created_at%TYPE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.template_key,t.version,t.channel,t.subject,t.body,t.active,t.created_by,t.approved_by,t.approved_at,t.created_at
 FROM public.broadcast_message_templates t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.broadcast_message_templates(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_message_templates(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.broadcast_message_templates(uuid,uuid) TO app_role;
GRANT SELECT(id,application_reference,status,requester_role,death_date,created_at,updated_at,is_late,requester_id,deceased_user_id,assigned_agent_id,current_holder_role,current_holder_id,form_details) ON public.death_claims TO ghhf_dashboard_reader;
CREATE FUNCTION ghhf_workspace.death_claims(uuid,uuid)
RETURNS TABLE(id public.death_claims.id%TYPE,application_reference public.death_claims.application_reference%TYPE,status public.death_claims.status%TYPE,requester_role public.death_claims.requester_role%TYPE,death_date public.death_claims.death_date%TYPE,created_at public.death_claims.created_at%TYPE,updated_at public.death_claims.updated_at%TYPE,is_late public.death_claims.is_late%TYPE,requester_id public.death_claims.requester_id%TYPE,deceased_user_id public.death_claims.deceased_user_id%TYPE,assigned_agent_id public.death_claims.assigned_agent_id%TYPE,current_holder_role public.death_claims.current_holder_role%TYPE,current_holder_id public.death_claims.current_holder_id%TYPE,deceased_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT t.id,t.application_reference,t.status,t.requester_role,t.death_date,t.created_at,t.updated_at,t.is_late,t.requester_id,t.deceased_user_id,t.assigned_agent_id,t.current_holder_role,t.current_holder_id,t.form_details->>'deceased_name'
 FROM public.death_claims t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$$;
ALTER FUNCTION ghhf_workspace.death_claims(uuid,uuid) OWNER TO ghhf_dashboard_reader;
REVOKE ALL ON FUNCTION ghhf_workspace.death_claims(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.death_claims(uuid,uuid) TO app_role;
COMMIT;
