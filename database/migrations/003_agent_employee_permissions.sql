BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect database';
    END IF;

    IF (SELECT count(*) FROM roles) <> 6 THEN
        RAISE EXCEPTION 'Unexpected role architecture';
    END IF;

    IF to_regclass('public.member_profiles') IS NULL THEN
        RAISE EXCEPTION 'MASTER05 prerequisite missing';
    END IF;
END
$guard$;

CREATE TABLE areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    area_type TEXT NOT NULL CHECK (
        area_type IN ('STATE','DISTRICT','BLOCK','CITY','VILLAGE','OTHER')
    ),
    parent_id UUID REFERENCES areas(id),
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (parent_id IS DISTINCT FROM id)
);

CREATE TABLE agent_levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    rank INTEGER NOT NULL UNIQUE CHECK(rank BETWEEN 1 AND 9999),
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE agent_number_seq START WITH 1;
CREATE SEQUENCE employee_number_seq START WITH 1;

CREATE TABLE agent_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    agent_number TEXT NOT NULL UNIQUE DEFAULT
        ('AG-' || lpad(nextval('agent_number_seq')::text,8,'0')),
    phone TEXT,
    address TEXT,
    area_id UUID REFERENCES areas(id),
    level_id UUID REFERENCES agent_levels(id),
    parent_agent_id UUID REFERENCES agent_profiles(user_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (parent_agent_id IS DISTINCT FROM user_id)
);

CREATE TABLE agent_level_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL REFERENCES agent_profiles(user_id),
    old_level_id UUID REFERENCES agent_levels(id),
    new_level_id UUID REFERENCES agent_levels(id),
    changed_by UUID NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employee_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    employee_number TEXT NOT NULL UNIQUE DEFAULT
        ('EMP-' || lpad(nextval('employee_number_seq')::text,8,'0')),
    phone TEXT,
    address TEXT,
    department TEXT,
    joining_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE permission_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    permission_code TEXT NOT NULL REFERENCES permissions(code),
    action TEXT NOT NULL CHECK(action IN ('GRANT','REVOKE')),
    changed_by UUID NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX areas_parent_idx ON areas(parent_id);
CREATE INDEX agent_area_idx ON agent_profiles(area_id);
CREATE INDEX agent_level_idx ON agent_profiles(level_id);
CREATE INDEX agent_parent_idx ON agent_profiles(parent_agent_id);
CREATE INDEX permission_history_user_idx ON permission_history(user_id);

INSERT INTO agent_profiles(user_id)
SELECT id FROM users WHERE role_code IN ('AGENT','SUB_AGENT')
ON CONFLICT DO NOTHING;

INSERT INTO employee_profiles(user_id)
SELECT id FROM users WHERE role_code='EMPLOYEE'
ON CONFLICT DO NOTHING;

INSERT INTO permissions(code,description) VALUES
('directory.agents.read','View agent directory'),
('directory.areas.read','View area directory'),
('directory.levels.read','View agent levels'),
('directory.employees.read','View employee directory'),
('directory.designations.read','View employee designations')
ON CONFLICT(code) DO NOTHING;

COMMIT;