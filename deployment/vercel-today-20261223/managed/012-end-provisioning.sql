REVOKE CREATE ON DATABASE ghhf_live FROM app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;
REVOKE CREATE ON SCHEMA public,ghhf_auth,ghhf_broadcast,ghhf_finance,ghhf_notification,ghhf_withdraw,ghhf_workspace FROM app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;
-- Restore the original schema ACLs after removing temporary CREATE grants.
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_finance_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_broadcast_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO app_role;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_workspace_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_notification_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_dashboard_reader;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_cms_draft119_writer;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_cms_media_writer;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_cms_lifecycle_writer;
GRANT USAGE ON SCHEMA ghhf_broadcast TO app_role;
GRANT USAGE ON SCHEMA ghhf_finance TO app_role;
GRANT USAGE ON SCHEMA ghhf_notification TO app_role;
GRANT USAGE ON SCHEMA ghhf_notification TO ghhf_notification_owner;
GRANT USAGE ON SCHEMA ghhf_withdraw TO app_role;
GRANT USAGE ON SCHEMA ghhf_workspace TO app_role;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_dashboard_reader;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_cms_draft119_writer;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_cms_media_writer;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_cms_lifecycle_writer;
GRANT USAGE ON SCHEMA public TO ghhf_auth_owner;
GRANT USAGE ON SCHEMA public TO ghhf_finance_owner;
GRANT USAGE ON SCHEMA public TO ghhf_broadcast_owner;
GRANT USAGE ON SCHEMA public TO app_role;
GRANT USAGE ON SCHEMA public TO app_role_poster;
GRANT USAGE ON SCHEMA public TO ghhf_workspace_owner;
GRANT USAGE ON SCHEMA public TO ghhf_notification_owner;
GRANT USAGE ON SCHEMA public TO ghhf_dashboard_reader;
GRANT USAGE ON SCHEMA public TO ghhf_cms_draft119_writer;
GRANT USAGE ON SCHEMA public TO ghhf_cms_media_writer;
GRANT USAGE ON SCHEMA public TO ghhf_cms_lifecycle_writer;
REVOKE app_role_poster FROM CURRENT_USER;
REVOKE ghhf_auth_owner FROM CURRENT_USER;
REVOKE ghhf_broadcast_owner FROM CURRENT_USER;
REVOKE ghhf_cms_draft119_writer FROM CURRENT_USER;
REVOKE ghhf_cms_lifecycle_writer FROM CURRENT_USER;
REVOKE ghhf_cms_media_writer FROM CURRENT_USER;
REVOKE ghhf_dashboard_reader FROM CURRENT_USER;
REVOKE ghhf_finance_owner FROM CURRENT_USER;
REVOKE ghhf_notification_owner FROM CURRENT_USER;
REVOKE ghhf_owner FROM CURRENT_USER;
REVOKE ghhf_workspace_owner FROM CURRENT_USER;
REVOKE app_role FROM CURRENT_USER;
-- Neon/PostgreSQL 16 retains creator ADMIN-only grants made by cloud_admin.
-- They must not convey INHERIT or SET; do not attempt to revoke provider grants.
DO $guard$ BEGIN
 IF EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=ANY(ARRAY['app_role_poster','ghhf_auth_owner','ghhf_broadcast_owner','ghhf_cms_draft119_writer','ghhf_cms_lifecycle_writer','ghhf_cms_media_writer','ghhf_dashboard_reader','ghhf_finance_owner','ghhf_notification_owner','ghhf_owner','ghhf_workspace_owner','app_role']))
 OR EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid WHERE r.rolname=ANY(ARRAY['app_role_poster','ghhf_auth_owner','ghhf_broadcast_owner','ghhf_cms_draft119_writer','ghhf_cms_lifecycle_writer','ghhf_cms_media_writer','ghhf_dashboard_reader','ghhf_finance_owner','ghhf_notification_owner','ghhf_owner','ghhf_workspace_owner','app_role']) AND (m.inherit_option OR m.set_option OR NOT m.admin_option))
 THEN RAISE EXCEPTION 'Provisioning memberships still convey runtime capabilities'; END IF;
END $guard$;
