-- MASTER21: Agent Documents (ID Card and Appointment Letter)
-- Secure document infrastructure with template versioning and access control

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
    IF current_database() <> 'ghhf_v2' THEN
        RAISE EXCEPTION 'Incorrect target database';
    END IF;

    IF to_regclass('public.agent_profiles') IS NULL THEN
        RAISE EXCEPTION 'Agent profiles prerequisite missing';
    END IF;
END
$guard$;

-- Document Templates table
CREATE TABLE document_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_type TEXT NOT NULL CHECK (document_type IN ('ID_CARD', 'APPOINTMENT_LETTER')),
    version INTEGER NOT NULL DEFAULT 1,
    name TEXT NOT NULL,
    description TEXT,
    template_html TEXT NOT NULL,
    template_css TEXT,
    placeholders JSONB NOT NULL DEFAULT '[]',
    is_draft BOOLEAN NOT NULL DEFAULT TRUE,
    approved_by UUID REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(document_type, version)
);

-- Agent Documents table - generated documents for each agent
CREATE TABLE agent_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_user_id UUID NOT NULL REFERENCES users(id),
    document_type TEXT NOT NULL CHECK (document_type IN ('ID_CARD', 'APPOINTMENT_LETTER')),
    template_id UUID NOT NULL REFERENCES document_templates(id),
    template_version INTEGER NOT NULL,
    generated_html TEXT NOT NULL,
    generated_pdf BYTEA,
    pdf_sha256 CHAR(64),
    status TEXT NOT NULL DEFAULT 'GENERATED' CHECK (status IN ('GENERATED', 'APPROVED', 'REVOKED', 'EXPIRED')),
    valid_from DATE,
    valid_to DATE,
    issued_by UUID REFERENCES users(id),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_by UUID REFERENCES users(id),
    revoked_at TIMESTAMPTZ,
    revoke_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX agent_documents_agent_idx ON agent_documents(agent_user_id);
CREATE INDEX agent_documents_type_idx ON agent_documents(document_type);
CREATE INDEX agent_documents_status_idx ON agent_documents(status);
CREATE INDEX agent_documents_validity_idx ON agent_documents(valid_from, valid_to);

-- Default ID Card template (draft)
INSERT INTO document_templates(document_type, version, name, description, template_html, template_css, placeholders, is_draft, created_by)
VALUES (
    'ID_CARD',
    1,
    'Default Agent ID Card',
    'Standard GHHF Agent ID Card template - DRAFT',
    '<div class="id-card">
        <div class="card-header">
            <div class="logo-section">
                <img src="data:image/svg+xml;base64,{{LOGO_BASE64}}" alt="GHHF Logo" class="logo"/>
                <div class="org-info">
                    <h2>GITHANA HELPING HANDS FOUNDATION</h2>
                    <span class="tagline">Seva • Samman • Samriddhi</span>
                </div>
            </div>
        </div>
        <div class="card-body">
            <div class="photo-section">
                <div class="photo-placeholder">{{AGENT_PHOTO}}</div>
            </div>
            <div class="details-section">
                <div class="detail-row"><span class="label">Name:</span> <span class="value">{{AGENT_NAME}}</span></div>
                <div class="detail-row"><span class="label">Registration ID:</span> <span class="value">{{AGENT_NUMBER}}</span></div>
                <div class="detail-row"><span class="label">Agent Level:</span> <span class="value">{{AGENT_LEVEL}}</span></div>
                <div class="detail-row"><span class="label">Area:</span> <span class="value">{{AREA_NAME}}</span></div>
                <div class="detail-row"><span class="label">Joining Date:</span> <span class="value">{{JOINING_DATE}}</span></div>
                <div class="detail-row"><span class="label">Status:</span> <span class="value status-{{ACCOUNT_STATUS}}">{{ACCOUNT_STATUS}}</span></div>
            </div>
        </div>
        <div class="card-footer">
            <div class="qr-section">
                <div class="qr-placeholder">QR CODE: {{AGENT_NUMBER}}</div>
                <span class="verify-text">Scan to verify</span>
            </div>
            <div class="auth-section">
                <div class="signature-line"></div>
                <span>Authorized Signatory</span>
            </div>
        </div>
    </div>',
    '.id-card { width: 3.375in; height: 2.125in; border: 2px solid #1a5c2e; border-radius: 8px; font-family: Arial, sans-serif; background: white; padding: 12px; box-sizing: border-box; }
    .card-header { border-bottom: 1px solid #1a5c2e; padding-bottom: 8px; margin-bottom: 8px; }
    .logo-section { display: flex; align-items: center; gap: 8px; }
    .logo { width: 48px; height: 48px; }
    .org-info h2 { margin: 0; font-size: 14px; color: #1a5c2e; font-weight: bold; }
    .tagline { font-size: 9px; color: #666; }
    .card-body { display: flex; gap: 12px; height: calc(100% - 80px); }
    .photo-section { width: 80px; flex-shrink: 0; }
    .photo-placeholder { width: 80px; height: 100px; border: 1px dashed #ccc; display: flex; align-items: center; justify-content: center; font-size: 10px; color: #999; background: #f9f9f9; }
    .details-section { flex: 1; display: flex; flex-direction: column; justify-content: center; }
    .detail-row { display: flex; gap: 6px; margin: 3px 0; font-size: 10px; }
    .label { font-weight: bold; color: #333; min-width: 80px; }
    .value { color: #555; }
    .status-ACTIVE { color: #1a5c2e; font-weight: bold; }
    .status-INACTIVE { color: #cc0000; font-weight: bold; }
    .card-footer { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #1a5c2e; padding-top: 8px; margin-top: 8px; font-size: 9px; }
    .qr-section { text-align: center; }
    .qr-placeholder { width: 60px; height: 60px; border: 1px solid #1a5c2e; display: flex; align-items: center; justify-content: center; font-size: 7px; color: #1a5c2e; margin: 0 auto 4px; }
    .verify-text { font-size: 7px; color: #666; }
    .auth-section { text-align: right; }
    .signature-line { width: 120px; border-top: 1px solid #333; margin: 0 0 2px auto; }',
    '["LOGO_BASE64", "AGENT_PHOTO", "AGENT_NAME", "AGENT_NUMBER", "AGENT_LEVEL", "AREA_NAME", "JOINING_DATE", "ACCOUNT_STATUS"]'::jsonb,
    TRUE,
    NULL
) ON CONFLICT DO NOTHING;

-- Default Appointment Letter template (draft)
INSERT INTO document_templates(document_type, version, name, description, template_html, template_css, placeholders, is_draft, created_by)
VALUES (
    'APPOINTMENT_LETTER',
    1,
    'Default Agent Appointment Letter',
    'Standard GHHF Agent Appointment Letter template - DRAFT',
    '<div class="appointment-letter">
        <div class="letterhead">
            <div class="logo-section">
                <img src="data:image/svg+xml;base64,{{LOGO_BASE64}}" alt="GHHF Logo" class="logo"/>
                <div class="org-info">
                    <h1>GITHANA HELPING HANDS FOUNDATION</h1>
                    <p class="address">{{FOUNDATION_ADDRESS}}</p>
                    <p class="contact">Phone: {{FOUNDATION_PHONE}} | Email: {{FOUNDATION_EMAIL}}</p>
                </div>
            </div>
            <hr class="header-line"/>
        </div>
        <div class="letter-body">
            <div class="date-ref">
                <p>Date: {{ISSUE_DATE}}</p>
                <p>Ref: {{APPOINTMENT_REF}}</p>
            </div>
            <p class="to">To,</p>
            <p class="name">{{AGENT_NAME}}</p>
            <p class="address">{{AGENT_ADDRESS}}</p>
            <p class="subject">Subject: Appointment as {{AGENT_LEVEL}} (Registration ID: {{AGENT_NUMBER}})</p>
            <div class="content">
                <p>Dear {{AGENT_NAME}},</p>
                <p>We are pleased to inform you that you have been appointed as a <strong>{{AGENT_LEVEL}}</strong> with Gitahana Helping Hands Foundation (GHHF), effective from <strong>{{JOINING_DATE}}</strong>.</p>
                <p>Your registration ID is <strong>{{AGENT_NUMBER}}</strong> and you will be operating in the <strong>{{AREA_NAME}}</strong> area.</p>
                <p>As an appointed agent, you are expected to:</p>
                <ul>
                    <li>Promote the Foundation''s mission of Seva, Samman, and Samriddhi</li>
                    <li>Register members and facilitate their participation in Foundation programs</li>
                    <li>Maintain accurate records and follow all Foundation guidelines</li>
                    <li>Uphold the highest standards of integrity and service</li>
                </ul>
                <p>This appointment is subject to the terms and conditions outlined in the GHHF Agent Policy Document and may be reviewed periodically.</p>
                <p>We welcome you to the GHHF family and look forward to your valuable contribution to our shared mission.</p>
            </div>
            <div class="closing">
                <p>Yours sincerely,</p>
                <div class="signature-block">
                    <div class="signature-line"></div>
                    <p><strong>{{AUTHORIZED_SIGNATORY_NAME}}</strong></p>
                    <p>{{AUTHORIZED_SIGNATORY_TITLE}}</p>
                    <p>Gitahana Helping Hands Foundation</p>
                </div>
            </div>
        </div>
        <div class="letter-footer">
            <p class="disclaimer"><strong>Note:</strong> This is a {{DRAFT_STATUS}} document. {{VALIDITY_NOTE}}</p>
            <p class="verify">Verify at: {{VERIFICATION_URL}}</p>
        </div>
    </div>',
    '.appointment-letter { width: 210mm; min-height: 297mm; padding: 20mm; box-sizing: border-box; font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.6; color: #333; }
    .letterhead { text-align: center; margin-bottom: 20px; }
    .logo-section { display: flex; align-items: center; justify-content: center; gap: 15px; margin-bottom: 10px; }
    .logo { width: 80px; height: 80px; }
    .org-info h1 { margin: 0; font-size: 18pt; color: #1a5c2e; font-weight: bold; }
    .address { margin: 5px 0; font-size: 10pt; color: #666; }
    .contact { margin: 5px 0; font-size: 10pt; color: #666; }
    .header-line { border: none; border-top: 2px solid #1a5c2e; margin: 15px 0; }
    .date-ref { text-align: right; margin-bottom: 20px; font-size: 11pt; }
    .to { font-weight: bold; margin-bottom: 5px; }
    .name { font-weight: bold; font-size: 14pt; margin: 5px 0; }
    .address { font-size: 11pt; color: #666; margin: 2px 0; }
    .subject { font-weight: bold; text-decoration: underline; margin: 20px 0 10px; text-align: center; }
    .content { text-align: justify; margin-bottom: 20px; }
    .content ul { margin: 10px 0; padding-left: 20px; }
    .content li { margin: 5px 0; }
    .closing { margin-top: 30px; text-align: right; }
    .signature-block { display: inline-block; text-align: center; margin-top: 50px; }
    .signature-line { width: 200px; border-top: 1px solid #333; margin: 0 auto 10px; }
    .letter-footer { margin-top: 30px; padding-top: 15px; border-top: 1px solid #ccc; font-size: 9pt; color: #666; }
    .disclaimer { font-style: italic; }
    .verify { text-align: center; margin-top: 10px; font-size: 9pt; color: #1a5c2e; }',
    '["LOGO_BASE64", "FOUNDATION_ADDRESS", "FOUNDATION_PHONE", "FOUNDATION_EMAIL", "ISSUE_DATE", "APPOINTMENT_REF", "AGENT_NAME", "AGENT_ADDRESS", "AGENT_LEVEL", "AGENT_NUMBER", "AREA_NAME", "JOINING_DATE", "AUTHORIZED_SIGNATORY_NAME", "AUTHORIZED_SIGNATORY_TITLE", "DRAFT_STATUS", "VALIDITY_NOTE", "VERIFICATION_URL"]'::jsonb,
    TRUE,
    NULL
) ON CONFLICT DO NOTHING;

-- Function to generate ID Card placeholders for an agent
CREATE OR REPLACE FUNCTION get_id_card_placeholders(p_agent_user_id UUID)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
    v_result JSONB;
    v_agent RECORD;
    v_logo_base64 TEXT := ''; -- Placeholder for actual logo
BEGIN
    SELECT 
        u.full_name,
        u.email,
        u.active,
        ap.agent_number,
        ap.created_at,
        al.name AS agent_level,
        a.name AS area_name
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    LEFT JOIN agent_levels al ON al.id = ap.level_id
    LEFT JOIN areas a ON a.id = ap.area_id
    WHERE u.id = p_agent_user_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN '{}'::jsonb;
    END IF;
    
    v_result := jsonb_build_object(
        'LOGO_BASE64', v_logo_base64,
        'AGENT_PHOTO', '<div class="initials">' || upper(substring(v_agent.full_name from 1 for 1)) || '</div>',
        'AGENT_NAME', v_agent.full_name,
        'AGENT_NUMBER', v_agent.agent_number,
        'AGENT_LEVEL', COALESCE(v_agent.agent_level, 'Agent'),
        'AREA_NAME', COALESCE(v_agent.area_name, 'Not Assigned'),
        'JOINING_DATE', to_char(v_agent.created_at, 'DD Mon YYYY'),
        'ACCOUNT_STATUS', CASE WHEN v_agent.active THEN 'ACTIVE' ELSE 'INACTIVE' END
    );
    
    RETURN v_result;
END $$;

-- Function to generate Appointment Letter placeholders for an agent
CREATE OR REPLACE FUNCTION get_appointment_letter_placeholders(p_agent_user_id UUID)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
    v_result JSONB;
    v_agent RECORD;
    v_logo_base64 TEXT := '';
BEGIN
    SELECT 
        u.full_name,
        u.email,
        u.active,
        ap.agent_number,
        ap.created_at,
        ap.address,
        al.name AS agent_level,
        a.name AS area_name
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    LEFT JOIN agent_levels al ON al.id = ap.level_id
    LEFT JOIN areas a ON a.id = ap.area_id
    WHERE u.id = p_agent_user_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN '{}'::jsonb;
    END IF;
    
    v_result := jsonb_build_object(
        'LOGO_BASE64', v_logo_base64,
        'FOUNDATION_ADDRESS', 'Registered Office: 123 Service Road, Compassion City, CC 123456',
        'FOUNDATION_PHONE', '+91-XXXXXXXXXX',
        'FOUNDATION_EMAIL', 'info@ghhf.org',
        'ISSUE_DATE', to_char(CURRENT_DATE, 'DD Mon YYYY'),
        'APPOINTMENT_REF', 'GHHF/APPT/' || to_char(CURRENT_DATE, 'YYYY') || '/' || v_agent.agent_number,
        'AGENT_NAME', v_agent.full_name,
        'AGENT_ADDRESS', COALESCE(v_agent.address, 'Address not provided'),
        'AGENT_LEVEL', COALESCE(v_agent.agent_level, 'Agent'),
        'AGENT_NUMBER', v_agent.agent_number,
        'AREA_NAME', COALESCE(v_agent.area_name, 'Not Assigned'),
        'JOINING_DATE', to_char(v_agent.created_at, 'DD Mon YYYY'),
        'AUTHORIZED_SIGNATORY_NAME', 'Authorized Signatory',
        'AUTHORIZED_SIGNATORY_TITLE', 'Director, GHHF',
        'DRAFT_STATUS', 'DRAFT',
        'VALIDITY_NOTE', 'Official signatures and validity period require ADMIN approval.',
        'VERIFICATION_URL', 'https://ghhf.org/verify/' || v_agent.agent_number
    );
    
    RETURN v_result;
END $$;

COMMIT;