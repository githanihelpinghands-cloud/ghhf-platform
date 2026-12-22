BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF (SELECT count(*) FROM roles) <> 6 THEN
        RAISE EXCEPTION 'Unexpected role architecture';
    END IF;
END
$guard$;

CREATE TABLE member_verifications (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'UNVERIFIED'
        CHECK (status IN ('UNVERIFIED','VERIFIED','REJECTED')),
    reason TEXT,
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE member_number_seq START WITH 1;

CREATE TABLE member_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id),
    membership_number TEXT NOT NULL UNIQUE DEFAULT
        ('GHHF-' || lpad(nextval('member_number_seq')::text,8,'0')),
    phone TEXT,
    date_of_birth DATE,
    address TEXT,
    district TEXT,
    state TEXT,
    postal_code TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE member_kyc_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    document_type TEXT NOT NULL CHECK (
        document_type IN (
            'IDENTITY_PROOF',
            'ADDRESS_PROOF',
            'PHOTOGRAPH',
            'OTHER'
        )
    ),
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (
        mime_type IN (
            'application/pdf',
            'image/jpeg',
            'image/png'
        )
    ),
    file_data BYTEA NOT NULL,
    file_size INTEGER NOT NULL CHECK (
        file_size BETWEEN 1 AND 5242880
    ),
    sha256 TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','APPROVED','REJECTED')),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    reviewed_by UUID REFERENCES users(id),
    review_reason TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK (octet_length(file_data) = file_size),
    UNIQUE(user_id, document_type, sha256)
);

CREATE INDEX member_verification_status_idx
    ON member_verifications(status);

CREATE INDEX member_kyc_user_idx
    ON member_kyc_documents(user_id);

CREATE INDEX member_kyc_status_idx
    ON member_kyc_documents(status);

CREATE INDEX member_profiles_number_idx
    ON member_profiles(membership_number);

INSERT INTO member_verifications(user_id)
SELECT id FROM users
WHERE role_code = 'MEMBER'
ON CONFLICT DO NOTHING;

INSERT INTO member_profiles(user_id)
SELECT id FROM users
WHERE role_code = 'MEMBER'
ON CONFLICT DO NOTHING;

COMMIT;