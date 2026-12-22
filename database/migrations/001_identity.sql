BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS roles (
    code VARCHAR(30) PRIMARY KEY,
    name VARCHAR(100) NOT NULL
);

INSERT INTO roles(code,name) VALUES
('ADMIN','Administrator'),
('SUB_ADMIN','Sub Administrator'),
('AGENT','Agent'),
('SUB_AGENT','Sub Agent'),
('EMPLOYEE','Employee'),
('MEMBER','Member')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS designations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) UNIQUE NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO designations(name) VALUES
('Manager'),
('Accountant'),
('Office Staff'),
('Field Staff'),
('Computer Operator'),
('HR'),
('Other Employees')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash TEXT NOT NULL,
    role_code VARCHAR(30) NOT NULL REFERENCES roles(code),
    designation_id UUID REFERENCES designations(id),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
      designation_id IS NULL OR role_code = 'EMPLOYEE'
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
ON users(LOWER(email));

CREATE TABLE IF NOT EXISTS permissions (
    code VARCHAR(120) PRIMARY KEY,
    description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_permissions (
    user_id UUID NOT NULL REFERENCES users(id),
    permission_code VARCHAR(120) NOT NULL REFERENCES permissions(code),
    granted_by UUID NOT NULL REFERENCES users(id),
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY(user_id, permission_code)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_id UUID REFERENCES users(id),
    action VARCHAR(120) NOT NULL,
    entity_type VARCHAR(100),
    entity_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS sessions_user_idx
ON sessions(user_id);

CREATE TABLE IF NOT EXISTS feature_flags (
    code VARCHAR(100) PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO feature_flags(code) VALUES
('LIVE_FINANCE'),
('PAYMENT_GATEWAY'),
('LIVE_WHATSAPP'),
('LIVE_EMAIL'),
('PRODUCTION_DEPLOYMENT')
ON CONFLICT DO NOTHING;

COMMIT;