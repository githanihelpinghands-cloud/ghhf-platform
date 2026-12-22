BEGIN;

CREATE TABLE workspace_private_evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    record_id uuid NOT NULL,
    module_key text NOT NULL CHECK (module_key IN ('claims','complaints')),
    original_name text NOT NULL CHECK (length(btrim(original_name)) BETWEEN 1 AND 255),
    mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','application/pdf')),
    file_data bytea NOT NULL CHECK (octet_length(file_data) BETWEEN 1 AND 5242880),
    sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    uploaded_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (record_id,module_key) REFERENCES workspace_records(id,module_key),
    UNIQUE (record_id,sha256)
);

ALTER TABLE workspace_history DROP CONSTRAINT workspace_history_action_check;
ALTER TABLE workspace_history ADD CONSTRAINT workspace_history_action_check CHECK (action IN (
    'CREATE','UPDATE','SUBMIT','APPROVE','REJECT','PUBLISH','UNPUBLISH',
    'RESOLVE','ARCHIVE','ASSIGN','GRANT','REVOKE','VERIFY','CANCEL','REOPEN'
));

CREATE TABLE workspace_closure_policies (
    policy_key text PRIMARY KEY CHECK (policy_key IN ('death-claim','event-cancellation','complaint-reopening')),
    configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration)='object'),
    updated_by uuid NOT NULL REFERENCES users(id),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
