BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() NOT IN ('ghhf_v2', 'ghhf_finance_qa') THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;
    IF current_schema() <> 'public'
       OR to_regclass('public.users') IS NULL
       OR to_regclass('public.roles') IS NULL
       OR to_regclass('public.permissions') IS NULL
       OR to_regclass('public.user_permissions') IS NULL
       OR to_regclass('public.permission_history') IS NULL
       OR to_regclass('public.feature_flags') IS NULL THEN
        RAISE EXCEPTION 'Identity schema prerequisite missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM roles WHERE code = 'ADMIN')
       OR NOT EXISTS (SELECT 1 FROM roles WHERE code = 'SUB_ADMIN')
       OR NOT EXISTS (SELECT 1 FROM roles WHERE code = 'EMPLOYEE')
       OR NOT EXISTS (SELECT 1 FROM roles WHERE code = 'MEMBER')
       OR NOT EXISTS (SELECT 1 FROM roles WHERE code = 'AGENT')
       OR NOT EXISTS (SELECT 1 FROM roles WHERE code = 'SUB_AGENT') THEN
        RAISE EXCEPTION 'Unexpected role architecture';
    END IF;
END
$guard$;

CREATE TABLE workspace_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_key TEXT NOT NULL CHECK (module_key IN (
        'claims', 'withdrawals', 'benefits', 'his-claims', 'events',
        'event-bookings', 'event-attendance', 'complaints', 'benefit-rules',
        'broadcasts', 'broadcast-providers', 'cms', 'global-settings',
        'user-permissions', 'activity'
    )),
    title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(payload) = 'object'),
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
        'DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PUBLISHED',
        'UNPUBLISHED', 'RESOLVED', 'ARCHIVED', 'OPEN', 'BOOKED'
    )),
    owner UUID NOT NULL REFERENCES users(id),
    assigned_to UUID REFERENCES users(id),
    due_date DATE,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    created_by UUID NOT NULL REFERENCES users(id),
    updated_by UUID NOT NULL REFERENCES users(id),
    submitted_at TIMESTAMPTZ,
    approved_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at >= starts_at),
    UNIQUE (id, module_key)
);

CREATE TABLE workspace_history (
    id BIGSERIAL PRIMARY KEY,
    record_id UUID NOT NULL,
    module_key TEXT NOT NULL CHECK (module_key IN (
        'claims', 'withdrawals', 'benefits', 'his-claims', 'events',
        'event-bookings', 'event-attendance', 'complaints', 'benefit-rules',
        'broadcasts', 'broadcast-providers', 'cms', 'global-settings',
        'user-permissions', 'activity'
    )),
    actor_id UUID NOT NULL REFERENCES users(id),
    action TEXT NOT NULL CHECK (action IN (
        'CREATE', 'UPDATE', 'SUBMIT', 'APPROVE', 'REJECT', 'PUBLISH',
        'UNPUBLISH', 'RESOLVE', 'ARCHIVE', 'ASSIGN', 'GRANT', 'REVOKE'
    )),
    old_value JSONB CHECK (old_value IS NULL OR jsonb_typeof(old_value) = 'object'),
    new_value JSONB CHECK (new_value IS NULL OR jsonb_typeof(new_value) = 'object'),
    reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (record_id, module_key) REFERENCES workspace_records(id, module_key)
);

CREATE TABLE workspace_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_key TEXT NOT NULL CHECK (module_key IN ('cms')),
    original_name TEXT NOT NULL CHECK (length(btrim(original_name)) BETWEEN 1 AND 255),
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','application/pdf')),
    file_data BYTEA NOT NULL,
    file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 5242880),
    sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (octet_length(file_data)=file_size),
    UNIQUE(module_key,sha256)
);

CREATE TABLE admin_backup_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name TEXT NOT NULL UNIQUE,
    storage_path TEXT NOT NULL UNIQUE,
    sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    status TEXT NOT NULL CHECK (status IN ('VERIFIED','FAILED')),
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX workspace_records_module_updated_idx
    ON workspace_records(module_key, updated_at DESC, id);
CREATE INDEX workspace_records_module_status_idx
    ON workspace_records(module_key, status, updated_at DESC);
CREATE INDEX workspace_records_owner_idx
    ON workspace_records(owner, module_key, updated_at DESC);
CREATE INDEX workspace_records_assignee_idx
    ON workspace_records(assigned_to, module_key, updated_at DESC)
    WHERE assigned_to IS NOT NULL;
CREATE INDEX workspace_records_payload_idx
    ON workspace_records USING GIN(payload);
CREATE INDEX workspace_history_record_idx
    ON workspace_history(record_id, created_at, id);
CREATE INDEX workspace_history_actor_idx
    ON workspace_history(actor_id, created_at DESC);
CREATE INDEX workspace_media_uploaded_idx
    ON workspace_media(uploaded_by,created_at DESC);
CREATE INDEX admin_backup_created_idx
    ON admin_backup_records(created_at DESC);

CREATE OR REPLACE FUNCTION prevent_workspace_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Workspace history is append-only';
END;
$$;

CREATE TRIGGER workspace_history_append_only
BEFORE UPDATE OR DELETE ON workspace_history
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_history_mutation();

INSERT INTO permissions(code, description)
SELECT 'workspace.' || module_key || '.' || capability,
       initcap(replace(module_key, '-', ' ')) || ' workspace ' || capability
FROM unnest(ARRAY[
    'claims', 'withdrawals', 'benefits', 'his-claims', 'events',
    'event-bookings', 'event-attendance', 'complaints', 'benefit-rules',
    'broadcasts', 'broadcast-providers', 'cms', 'global-settings',
    'user-permissions', 'activity'
]) AS modules(module_key)
CROSS JOIN unnest(ARRAY['read', 'write', 'approve']) AS capabilities(capability)
ON CONFLICT (code) DO NOTHING;

INSERT INTO feature_flags(code, enabled) VALUES
    ('LIVE_BROADCASTS', FALSE),
    ('BROADCAST_DELIVERY', FALSE),
    ('BROADCAST_WHATSAPP', FALSE),
    ('BROADCAST_EMAIL', FALSE)
ON CONFLICT (code) DO UPDATE SET enabled = FALSE;

COMMIT;
