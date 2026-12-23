GRANT ghhf_owner TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON DATABASE ghhf_live TO ghhf_owner;
CREATE SCHEMA ghhf_deployment AUTHORIZATION ghhf_owner;
REVOKE ALL ON SCHEMA ghhf_deployment FROM PUBLIC;
CREATE TABLE ghhf_deployment.installation (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 installation_id uuid NOT NULL DEFAULT public.gen_random_uuid(),
 release text NOT NULL CHECK(release='fresh-20261223'),
 installed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 historical_records_imported boolean NOT NULL DEFAULT false CHECK(NOT historical_records_imported)
);
ALTER TABLE ghhf_deployment.installation OWNER TO ghhf_owner;
INSERT INTO ghhf_deployment.installation(singleton,release) VALUES(true,'fresh-20261223');

GRANT USAGE ON SCHEMA ghhf_deployment TO app_role;
GRANT SELECT(singleton,release,historical_records_imported) ON ghhf_deployment.installation TO app_role;
REVOKE CREATE ON DATABASE ghhf_live FROM ghhf_owner;
REVOKE ghhf_owner FROM CURRENT_USER;
