-- PREPARED ONLY. Approval and a new Neon PostgreSQL 16 ghhf_live database required.
DO $guard$ BEGIN
 IF current_database()<>'ghhf_live' OR current_setting('server_version_num')::integer NOT BETWEEN 160000 AND 169999
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname=session_user AND rolcreaterole)
 OR EXISTS(SELECT FROM pg_namespace WHERE nspname LIKE 'ghhf%')
 OR EXISTS(SELECT FROM pg_tables WHERE schemaname='public')
 OR EXISTS(SELECT FROM pg_roles WHERE rolname=ANY(ARRAY['app_role_poster','ghhf_auth_owner','ghhf_broadcast_owner','ghhf_cms_draft119_writer','ghhf_cms_lifecycle_writer','ghhf_cms_media_writer','ghhf_dashboard_reader','ghhf_finance_owner','ghhf_notification_owner','ghhf_owner','ghhf_workspace_owner','app_role']))
 THEN RAISE EXCEPTION 'Wrong provider, populated database or existing GHHF roles'; END IF;
END $guard$;
-- Provider SQL roles do not inherit neon_superuser. Temporary provisioning
-- membership allows object ownership transfers and is removed before validation.
SET LOCAL createrole_self_grant='set, inherit';
CREATE ROLE app_role_poster NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_auth_owner NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_broadcast_owner NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_cms_draft119_writer NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_cms_lifecycle_writer NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_cms_media_writer NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_dashboard_reader NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_finance_owner NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_notification_owner NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_owner NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ghhf_workspace_owner NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE app_role NOLOGIN NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT CREATE ON DATABASE ghhf_live TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;
