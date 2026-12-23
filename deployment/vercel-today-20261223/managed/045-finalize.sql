REVOKE ghhf_owner,ghhf_finance_owner FROM CURRENT_USER;
DO $guard$ BEGIN
 IF EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=ANY(ARRAY['app_role_poster','ghhf_auth_owner','ghhf_broadcast_owner','ghhf_cms_draft119_writer','ghhf_cms_lifecycle_writer','ghhf_cms_media_writer','ghhf_dashboard_reader','ghhf_finance_owner','ghhf_notification_owner','ghhf_owner','ghhf_workspace_owner','app_role']))
 OR EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname=ANY(ARRAY['app_role_poster','ghhf_auth_owner','ghhf_broadcast_owner','ghhf_cms_draft119_writer','ghhf_cms_lifecycle_writer','ghhf_cms_media_writer','ghhf_dashboard_reader','ghhf_finance_owner','ghhf_notification_owner','ghhf_owner','ghhf_workspace_owner','app_role']) AND (m.inherit_option OR m.set_option OR NOT m.admin_option))
 THEN RAISE EXCEPTION 'Final role isolation check failed'; END IF;
END $guard$;
