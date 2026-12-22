BEGIN;
SET LOCAL lock_timeout = '5s';
DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true)
    OR to_regclass('public.employee_documents') IS NULL THEN
    RAISE EXCEPTION 'Identity card migration target or prerequisites are invalid';
  END IF;
END
$guard$;
CREATE TABLE identity_card_templates (
  version integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  settings jsonb NOT NULL,
  approved_by uuid NOT NULL REFERENCES users(id),
  approved_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE identity_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  role_code varchar(30) NOT NULL REFERENCES roles(code) CHECK (role_code <> 'ADMIN'),
  version integer NOT NULL CHECK (version > 0),
  template_version integer REFERENCES identity_card_templates(version),
  snapshot_key text NOT NULL,
  verification_key text NOT NULL UNIQUE,
  public_verification boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('issued','superseded','revoked')),
  content bytea NOT NULL CHECK (octet_length(content) > 0),
  issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id,version)
);
CREATE UNIQUE INDEX identity_cards_one_issued ON identity_cards(owner_id) WHERE status='issued';
CREATE INDEX identity_card_audit_lookup ON audit_logs(entity_id,id DESC) WHERE entity_type='identity_card';
COMMIT;
