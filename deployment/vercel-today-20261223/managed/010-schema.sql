GRANT CREATE ON SCHEMA public TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;
-- Fresh schema only. No TABLE DATA, sequence values, or historical ledger data.
--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Debian 16.15-1.pgdg13+2)
-- Dumped by pg_dump version 16.15 (Debian 16.15-1.pgdg13+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: ghhf_auth; Type: SCHEMA; Schema: -; Owner: ghhf_auth_owner
--

CREATE SCHEMA ghhf_auth;
GRANT CREATE ON SCHEMA ghhf_auth TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;


ALTER SCHEMA ghhf_auth OWNER TO ghhf_auth_owner;

--
-- Name: ghhf_broadcast; Type: SCHEMA; Schema: -; Owner: ghhf_broadcast_owner
--

CREATE SCHEMA ghhf_broadcast;
GRANT CREATE ON SCHEMA ghhf_broadcast TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;


ALTER SCHEMA ghhf_broadcast OWNER TO ghhf_broadcast_owner;

--
-- Name: ghhf_finance; Type: SCHEMA; Schema: -; Owner: ghhf_finance_owner
--

CREATE SCHEMA ghhf_finance;
GRANT CREATE ON SCHEMA ghhf_finance TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;


ALTER SCHEMA ghhf_finance OWNER TO ghhf_finance_owner;

--
-- Name: ghhf_notification; Type: SCHEMA; Schema: -; Owner: ghhf_owner
--

CREATE SCHEMA ghhf_notification;
GRANT CREATE ON SCHEMA ghhf_notification TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;


ALTER SCHEMA ghhf_notification OWNER TO ghhf_owner;

--
-- Name: ghhf_withdraw; Type: SCHEMA; Schema: -; Owner: ghhf_finance_owner
--

CREATE SCHEMA ghhf_withdraw;
GRANT CREATE ON SCHEMA ghhf_withdraw TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;


ALTER SCHEMA ghhf_withdraw OWNER TO ghhf_finance_owner;

--
-- Name: ghhf_workspace; Type: SCHEMA; Schema: -; Owner: ghhf_workspace_owner
--

CREATE SCHEMA ghhf_workspace;
GRANT CREATE ON SCHEMA ghhf_workspace TO app_role_poster,ghhf_auth_owner,ghhf_broadcast_owner,ghhf_cms_draft119_writer,ghhf_cms_lifecycle_writer,ghhf_cms_media_writer,ghhf_dashboard_reader,ghhf_finance_owner,ghhf_notification_owner,ghhf_owner,ghhf_workspace_owner;


ALTER SCHEMA ghhf_workspace OWNER TO ghhf_workspace_owner;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: admin_profile_fund_balance(uuid, uuid, uuid); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_owner
--

CREATE FUNCTION ghhf_auth.admin_profile_fund_balance(actor uuid, sid uuid, subject_id uuid) RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT (SELECT coalesce(sum(CASE WHEN t.direction='CREDIT' THEN t.amount ELSE -t.amount END),0)
         FROM public.agent_fund_transactions AS t WHERE t.agent_id=subject_id)
 FROM ghhf_auth.session_actor(actor,sid) AS a
 WHERE a.id=actor AND a.role_code='ADMIN'
$$;


ALTER FUNCTION ghhf_auth.admin_profile_fund_balance(actor uuid, sid uuid, subject_id uuid) OWNER TO ghhf_owner;

--
-- Name: agent_number_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.agent_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.agent_number_seq OWNER TO ghhf_owner;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: agent_profiles; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_profiles (
    user_id uuid NOT NULL,
    agent_number text DEFAULT ('AG-'::text || lpad((nextval('public.agent_number_seq'::regclass))::text, 8, '0'::text)) NOT NULL,
    phone text,
    address text,
    area_id uuid,
    level_id uuid,
    parent_agent_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    first_month_end date,
    sub_agent_member_count_first_month integer DEFAULT 0 NOT NULL,
    total_sub_agent_member_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT agent_profiles_check CHECK ((parent_agent_id IS DISTINCT FROM user_id))
);


ALTER TABLE public.agent_profiles OWNER TO ghhf_owner;

--
-- Name: financial_collections; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reference character varying(64) NOT NULL,
    collector_id uuid NOT NULL,
    payer_id uuid,
    amount numeric(14,2) NOT NULL,
    currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    category character varying(80) NOT NULL,
    payment_method character varying(40),
    collected_at timestamp with time zone DEFAULT now() NOT NULL,
    description text,
    status character varying(16) DEFAULT 'PENDING'::character varying NOT NULL,
    created_by uuid NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    approved_by uuid,
    approved_at timestamp with time zone,
    rejected_by uuid,
    rejected_at timestamp with time zone,
    review_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_reference character varying(120),
    cheque_cleared_at timestamp with time zone,
    donor_name character varying(150),
    cash_custody_agent_id uuid,
    incentive_classification text,
    incentive_calculated boolean DEFAULT false NOT NULL,
    incentive_calculation_version integer,
    agent_activation_date date,
    sub_agent_activation_date date,
    CONSTRAINT financial_collections_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT financial_collections_check CHECK (((payer_id IS NULL) OR (payer_id <> collector_id))),
    CONSTRAINT financial_collections_check1 CHECK ((((status)::text <> ALL ((ARRAY['VERIFIED'::character varying, 'APPROVED'::character varying])::text[])) OR (verified_at IS NOT NULL))),
    CONSTRAINT financial_collections_check2 CHECK ((((status)::text <> 'APPROVED'::text) OR (approved_at IS NOT NULL))),
    CONSTRAINT financial_collections_check3 CHECK ((((status)::text <> 'REJECTED'::text) OR (rejected_at IS NOT NULL))),
    CONSTRAINT financial_collections_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT financial_collections_incentive_classification_check CHECK ((incentive_classification = ANY (ARRAY['REGISTRATION_INCENTIVE'::text, 'COLLECTION_INCENTIVE'::text, 'NO_INCENTIVE'::text]))),
    CONSTRAINT financial_collections_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'VERIFIED'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying])::text[])))
);


ALTER TABLE public.financial_collections OWNER TO ghhf_owner;

--
-- Name: financial_donations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_donations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reference character varying(64) NOT NULL,
    donor_user_id uuid,
    donor_name character varying(150),
    amount numeric(14,2) NOT NULL,
    currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    purpose character varying(160) NOT NULL,
    payment_method character varying(40),
    payment_reference character varying(120),
    donated_at timestamp with time zone DEFAULT now() NOT NULL,
    notes text,
    status character varying(16) DEFAULT 'PENDING'::character varying NOT NULL,
    created_by uuid NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    approved_by uuid,
    approved_at timestamp with time zone,
    rejected_by uuid,
    rejected_at timestamp with time zone,
    review_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    campaign_id uuid,
    cheque_cleared_at timestamp with time zone,
    CONSTRAINT financial_donations_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT financial_donations_check CHECK (((donor_user_id IS NOT NULL) OR (donor_name IS NOT NULL))),
    CONSTRAINT financial_donations_check1 CHECK ((((status)::text <> ALL ((ARRAY['VERIFIED'::character varying, 'APPROVED'::character varying])::text[])) OR (verified_at IS NOT NULL))),
    CONSTRAINT financial_donations_check2 CHECK ((((status)::text <> 'APPROVED'::text) OR (approved_at IS NOT NULL))),
    CONSTRAINT financial_donations_check3 CHECK ((((status)::text <> 'REJECTED'::text) OR (rejected_at IS NOT NULL))),
    CONSTRAINT financial_donations_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT financial_donations_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'VERIFIED'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying])::text[])))
);


ALTER TABLE public.financial_donations OWNER TO ghhf_owner;

--
-- Name: incentive_ledger; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.incentive_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    wallet_user_id uuid NOT NULL,
    entry_type text NOT NULL,
    source_entity_type text NOT NULL,
    source_entity_id uuid,
    amount numeric(14,2) NOT NULL,
    currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    calculation_basis jsonb DEFAULT '{}'::jsonb NOT NULL,
    calculation_rules_version integer DEFAULT 1 NOT NULL,
    related_member_id uuid,
    related_sub_agent_id uuid,
    related_withdrawal_id uuid,
    description text,
    created_by uuid,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fc_component_v4 CHECK (((calculation_rules_version IS DISTINCT FROM 4) OR ((source_entity_type = 'COLLECTION'::text) AND (source_entity_id IS NOT NULL) AND (COALESCE((calculation_basis ->> 'component'::text), ''::text) = ANY (ARRAY['registration'::text, 'combined'::text, 'collector'::text, 'sponsor'::text, 'parent'::text]))))),
    CONSTRAINT incentive_ledger_entry_type_check CHECK ((entry_type = ANY (ARRAY['DIRECT_MEMBER_REGISTRATION'::text, 'SUB_AGENT_REGISTRATION'::text, 'SUB_AGENT_MEMBER_REGISTRATION'::text, 'PARENT_AGENT_NETWORK'::text, 'PARENT_AGENT_NETWORK_REGISTRATION'::text, 'PARENT_AGENT_NETWORK_COLLECTION'::text, 'DIRECT_AGENT_COLLECTION'::text, 'SUB_AGENT_COLLECTION'::text, 'WITHDRAWAL_RESERVATION'::text, 'WITHDRAWAL_RELEASE'::text, 'WITHDRAWAL_COMPLETION'::text, 'ADJUSTMENT'::text]))),
    CONSTRAINT incentive_ledger_source_entity_type_check CHECK ((source_entity_type = ANY (ARRAY['MEMBER'::text, 'SUB_AGENT'::text, 'AGENT'::text, 'COLLECTION'::text, 'WITHDRAWAL_REQUEST'::text, 'MANUAL'::text]))),
    CONSTRAINT incentive_ledger_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'RESERVED'::text, 'RELEASED'::text, 'COMPLETED'::text])))
);


ALTER TABLE public.incentive_ledger OWNER TO ghhf_owner;

--
-- Name: member_number_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.member_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.member_number_seq OWNER TO ghhf_owner;

--
-- Name: member_profiles; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.member_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    membership_number text DEFAULT ('GHHF-'::text || lpad((nextval('public.member_number_seq'::regclass))::text, 8, '0'::text)) NOT NULL,
    phone text,
    date_of_birth date,
    address text,
    district text,
    state text,
    postal_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    registered_via_agent_id uuid,
    registered_via_sub_agent_id uuid,
    registration_amount numeric(14,2),
    incentive_calculated boolean DEFAULT false NOT NULL,
    incentive_calculation_version integer,
    first_month_boundary date,
    initial_registration_amount numeric(14,2),
    registration_incentive_calculated boolean DEFAULT false NOT NULL,
    registration_incentive_version integer
);


ALTER TABLE public.member_profiles OWNER TO ghhf_owner;

--
-- Name: member_verifications; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.member_verifications (
    user_id uuid NOT NULL,
    status text DEFAULT 'UNVERIFIED'::text NOT NULL,
    reason text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT member_verifications_status_check CHECK ((status = ANY (ARRAY['UNVERIFIED'::text, 'VERIFIED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.member_verifications OWNER TO ghhf_owner;

--
-- Name: users; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name character varying(150) NOT NULL,
    email character varying(254) NOT NULL,
    password_hash text NOT NULL,
    role_code character varying(30) NOT NULL,
    designation_id uuid,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_deceased boolean DEFAULT false NOT NULL,
    deceased_at timestamp with time zone,
    deceased_by uuid,
    deceased_reason text,
    date_of_birth date,
    residential_address text,
    CONSTRAINT users_check CHECK (((designation_id IS NULL) OR ((role_code)::text = 'EMPLOYEE'::text)))
);


ALTER TABLE public.users OWNER TO ghhf_owner;

--
-- Name: agent_member_directory; Type: VIEW; Schema: public; Owner: ghhf_owner
--

CREATE VIEW public.agent_member_directory AS
 SELECT mp.user_id AS member_id,
    u.full_name AS member_name,
    u.email AS member_email,
    u.active AS member_active,
    mp.membership_number,
    mp.phone,
    mp.date_of_birth,
    mp.address,
    mp.district,
    mp.state,
    mp.postal_code,
    mp.registered_via_agent_id,
    ra.full_name AS registering_agent_name,
    mp.registered_via_sub_agent_id,
    sa.full_name AS registering_sub_agent_name,
    ap.parent_agent_id,
    pa.full_name AS parent_agent_name,
    mp.created_at AS registration_date,
    mv.status AS kyc_status,
    mp.incentive_calculated,
    mp.incentive_calculation_version,
    mp.first_month_boundary,
    COALESCE(fc.collection_count, (0)::bigint) AS total_collections,
    COALESCE(fc.approved_amount, (0)::numeric) AS approved_collection_amount,
    COALESCE(fc.pending_amount, (0)::numeric) AS pending_collection_amount,
    COALESCE(fc.rejected_amount, (0)::numeric) AS rejected_collection_amount,
    COALESCE(fd.donation_count, (0)::bigint) AS total_donations,
    COALESCE(fd.approved_amount, (0)::numeric) AS approved_donation_amount,
    COALESCE(il.total_incentive, (0)::numeric) AS incentive_contribution
   FROM (((((((((public.member_profiles mp
     JOIN public.users u ON ((u.id = mp.user_id)))
     LEFT JOIN public.users ra ON ((ra.id = mp.registered_via_agent_id)))
     LEFT JOIN public.users sa ON ((sa.id = mp.registered_via_sub_agent_id)))
     LEFT JOIN public.agent_profiles ap ON ((ap.user_id = mp.registered_via_agent_id)))
     LEFT JOIN public.users pa ON ((pa.id = ap.parent_agent_id)))
     LEFT JOIN public.member_verifications mv ON ((mv.user_id = mp.user_id)))
     LEFT JOIN ( SELECT c.payer_id,
            count(*) AS collection_count,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'APPROVED'::text)), (0)::numeric) AS approved_amount,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'PENDING'::text)), (0)::numeric) AS pending_amount,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'REJECTED'::text)), (0)::numeric) AS rejected_amount
           FROM public.financial_collections c
          WHERE ((c.status)::text <> 'CANCELLED'::text)
          GROUP BY c.payer_id) fc ON ((fc.payer_id = mp.user_id)))
     LEFT JOIN ( SELECT d.donor_user_id,
            count(*) AS donation_count,
            COALESCE(sum(d.amount) FILTER (WHERE ((d.status)::text = 'APPROVED'::text)), (0)::numeric) AS approved_amount
           FROM public.financial_donations d
          WHERE ((d.status)::text <> 'CANCELLED'::text)
          GROUP BY d.donor_user_id) fd ON ((fd.donor_user_id = mp.user_id)))
     LEFT JOIN ( SELECT incentive_ledger.related_member_id,
            sum(incentive_ledger.amount) AS total_incentive
           FROM public.incentive_ledger
          WHERE ((incentive_ledger.related_member_id IS NOT NULL) AND (incentive_ledger.status = 'APPROVED'::text))
          GROUP BY incentive_ledger.related_member_id) il ON ((il.related_member_id = mp.user_id)));


ALTER VIEW public.agent_member_directory OWNER TO ghhf_owner;

--
-- Name: agent_directory(uuid, uuid); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_owner
--

CREATE FUNCTION ghhf_auth.agent_directory(actor uuid, sid uuid) RETURNS SETOF public.agent_member_directory
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT d.* FROM ghhf_auth.session_actor($1,$2) a
 JOIN public.agent_member_directory d ON
 (d.registered_via_agent_id=a.id OR d.parent_agent_id=a.id OR
  (a.role_code='SUB_AGENT' AND d.registered_via_sub_agent_id=a.id AND
   d.registered_via_agent_id=(SELECT ap.parent_agent_id FROM public.agent_profiles ap WHERE ap.user_id=a.id)))
 WHERE a.id=$1 AND a.role_code IN ('AGENT','SUB_AGENT')
$_$;


ALTER FUNCTION ghhf_auth.agent_directory(actor uuid, sid uuid) OWNER TO ghhf_owner;

--
-- Name: change_password(uuid, uuid, text, text); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

CREATE FUNCTION ghhf_auth.change_password(actor_id uuid, session_id uuid, current_password text, new_password text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
DECLARE
  candidate text;
BEGIN
  IF new_password IS NULL OR char_length(new_password)<12 OR octet_length(new_password)>72
     OR new_password !~ '[A-Z]' OR new_password !~ '[a-z]' OR new_password !~ '[0-9]' THEN
    RETURN 'POLICY';
  END IF;
  SELECT '$2a$' || substr(u.password_hash,5) INTO candidate
  FROM public.users u WHERE u.id=$1 AND u.active
    AND u.password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'
  FOR UPDATE;
  IF candidate IS NULL OR NOT EXISTS (SELECT FROM ghhf_auth.session_actor($1,$2))
     OR current_password IS NULL OR length(current_password)>128
     OR public.crypt(current_password,candidate) IS DISTINCT FROM candidate THEN
    RETURN 'DENIED';
  END IF;
  IF public.crypt(new_password,candidate)=candidate THEN RETURN 'REUSED'; END IF;
  UPDATE public.users u SET password_hash=public.crypt(new_password,public.gen_salt('bf',12)),
      updated_at=statement_timestamp() WHERE u.id=$1;
  UPDATE public.sessions s SET revoked_at=statement_timestamp()
  WHERE s.user_id=$1 AND s.id<>$2 AND s.revoked_at IS NULL;
  INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES($1,'PASSWORD_CHANGED','{}');
  RETURN 'CHANGED';
END
$_$;


ALTER FUNCTION ghhf_auth.change_password(actor_id uuid, session_id uuid, current_password text, new_password text) OWNER TO ghhf_auth_owner;

--
-- Name: login(text, text); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

CREATE FUNCTION ghhf_auth.login(login_email text, supplied_password text) RETURNS TABLE(id uuid, full_name character varying, email character varying, role_code character varying, session_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
DECLARE
  account record;
  candidate text;
  new_session uuid;
BEGIN
  IF login_email IS NULL OR supplied_password IS NULL OR length(login_email) > 254
     OR length(supplied_password) > 128 THEN
    RETURN;
  END IF;
  SELECT u.id,u.full_name,u.email,u.role_code,u.password_hash INTO account
  FROM public.users u WHERE lower(u.email) = lower(btrim(login_email)) AND u.active FOR SHARE;
  -- pgcrypto's bcrypt implementation uses the 2a marker. bcryptjs stores 2b.
  IF FOUND AND account.password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' THEN
    candidate := '$2a$' || substr(account.password_hash,5);
  END IF;
  IF candidate IS NULL OR public.crypt(supplied_password, candidate) IS DISTINCT FROM candidate THEN
    INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES(NULL,'LOGIN_FAILED','{}');
    RETURN;
  END IF;
  INSERT INTO public.sessions(user_id,expires_at)
  VALUES(account.id,statement_timestamp()+interval '8 hours') RETURNING sessions.id INTO new_session;
  INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES(account.id,'LOGIN_SUCCESS','{}');
  RETURN QUERY SELECT account.id,account.full_name,account.email,account.role_code,new_session;
END
$_$;


ALTER FUNCTION ghhf_auth.login(login_email text, supplied_password text) OWNER TO ghhf_auth_owner;

--
-- Name: logout(uuid, uuid); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

CREATE FUNCTION ghhf_auth.logout(actor_id uuid, session_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
BEGIN
  UPDATE public.sessions s SET revoked_at=statement_timestamp()
  WHERE s.id=$2 AND s.user_id=$1 AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp();
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.audit_logs(actor_id,action,metadata) VALUES($1,'LOGOUT','{}');
  RETURN true;
END
$_$;


ALTER FUNCTION ghhf_auth.logout(actor_id uuid, session_id uuid) OWNER TO ghhf_auth_owner;

--
-- Name: session_actor(uuid, uuid); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

CREATE FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) RETURNS TABLE(id uuid, full_name character varying, email character varying, role_code character varying)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
  SELECT u.id,u.full_name,u.email,u.role_code
  FROM public.sessions s JOIN public.users u ON u.id=s.user_id
  WHERE s.id=$2 AND u.id=$1 AND u.active AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
$_$;


ALTER FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) OWNER TO ghhf_auth_owner;

--
-- Name: sub_admin_history(uuid, uuid); Type: FUNCTION; Schema: ghhf_auth; Owner: ghhf_owner
--

CREATE FUNCTION ghhf_auth.sub_admin_history(actor uuid, sid uuid) RETURNS TABLE(permission_code text, action text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
 SELECT h.permission_code::text,h.action::text,h.created_at::timestamptz
 FROM ghhf_auth.session_actor(actor,sid) AS a
 JOIN public.permission_history AS h ON h.user_id=a.id
 WHERE a.id=actor AND a.role_code='SUB_ADMIN'
 ORDER BY h.created_at DESC LIMIT 50
$$;


ALTER FUNCTION ghhf_auth.sub_admin_history(actor uuid, sid uuid) OWNER TO ghhf_owner;

--
-- Name: claim_popup(uuid, uuid, uuid, boolean); Type: FUNCTION; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

CREATE FUNCTION ghhf_broadcast.claim_popup(actor uuid, session_id uuid, campaign uuid, include_fixtures boolean) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  claimed timestamptz;
BEGIN
  INSERT INTO public.campaign_popup_history(campaign_id,user_id,last_displayed_at)
  SELECT c.id,a.id,statement_timestamp()
  FROM public.donation_campaigns c JOIN ghhf_auth.session_actor(actor,session_id) a ON a.role_code=ANY(c.audience_roles)
  WHERE c.id=campaign AND c.status='ACTIVE' AND c.fund_classification IS NOT NULL
    AND c.starts_at<=statement_timestamp() AND c.ends_at>statement_timestamp()
    AND public.qa_fixture_visible('campaign',c.id,a.role_code='ADMIN' AND include_fixtures IS TRUE)
    AND EXISTS(SELECT FROM public.internal_broadcast_control ctl WHERE ctl.id=1 AND ctl.enabled)
    AND NOT EXISTS(SELECT FROM public.broadcast_settings s WHERE s.setting_key='popup_enabled' AND s.setting_value='false')
  FOR SHARE OF c
  ON CONFLICT(campaign_id,user_id) DO UPDATE SET
    last_displayed_at=statement_timestamp(),display_count=public.campaign_popup_history.display_count+1
  WHERE public.campaign_popup_history.last_displayed_at<=statement_timestamp()-interval '24 hours'
  RETURNING last_displayed_at INTO claimed;
  RETURN claimed;
END
$$;


ALTER FUNCTION ghhf_broadcast.claim_popup(actor uuid, session_id uuid, campaign uuid, include_fixtures boolean) OWNER TO ghhf_broadcast_owner;

--
-- Name: create_request(uuid, uuid, text, text, text, text, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

CREATE FUNCTION ghhf_broadcast.create_request(actor uuid, session_id uuid, title_arg text, purpose_arg text, description_arg text, amount_arg text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
DECLARE
  actor_role text;
  created record;
BEGIN
  SELECT role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id);
  IF actor_role NOT IN ('ADMIN','SUB_ADMIN','AGENT','SUB_AGENT','EMPLOYEE','MEMBER') OR actor_role IS NULL THEN
    RAISE EXCEPTION 'An active donation requester is required' USING ERRCODE='42501';
  END IF;
  IF title_arg IS NULL OR length(btrim(title_arg)) NOT BETWEEN 1 AND 200
    OR purpose_arg IS NULL OR length(btrim(purpose_arg)) NOT BETWEEN 1 AND 1000
    OR description_arg IS NULL OR length(btrim(description_arg)) NOT BETWEEN 1 AND 10000
    OR amount_arg IS NULL OR amount_arg !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$'
    OR amount_arg::numeric<=0 OR starts_arg IS NULL OR ends_arg IS NULL
    OR NOT isfinite(starts_arg) OR NOT isfinite(ends_arg) OR ends_arg<=starts_arg THEN
    RAISE EXCEPTION 'Invalid donation request' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.donation_requests(requester_id,requester_role,title,purpose,description,requested_amount,starts_at,ends_at)
  VALUES(actor,actor_role,btrim(title_arg),btrim(purpose_arg),btrim(description_arg),amount_arg::numeric,starts_arg,ends_arg)
  RETURNING id,title,status,requested_amount::text,starts_at,ends_at,created_at INTO created;
  INSERT INTO public.donation_broadcast_audit(actor_id,entity_type,entity_id,action)
  VALUES(actor,'DONATION_REQUEST',created.id,'CREATE_DRAFT');
  RETURN to_jsonb(created);
END
$_$;


ALTER FUNCTION ghhf_broadcast.create_request(actor uuid, session_id uuid, title_arg text, purpose_arg text, description_arg text, amount_arg text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) OWNER TO ghhf_broadcast_owner;

--
-- Name: decide_request(uuid, uuid, uuid, text, text, text[], text, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

CREATE FUNCTION ghhf_broadcast.decide_request(actor uuid, session_id uuid, request_id_arg uuid, decision text, reason text, audience_arg text[], fund text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  requested public.donation_requests%ROWTYPE;
  actor_role text;
  campaign record;
  image_id uuid;
  due_at timestamptz;
  details jsonb := '{}'::jsonb;
  result jsonb;
BEGIN
  SELECT role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id);
  IF actor_role IS NULL OR (decision IS DISTINCT FROM 'SUBMIT' AND actor_role<>'ADMIN') THEN
    RAISE EXCEPTION 'An authorized donation requester or reviewer is required' USING ERRCODE='42501';
  END IF;
  IF decision IS NULL OR decision NOT IN ('SUBMIT','APPROVE','REJECT') THEN
    RAISE EXCEPTION 'Invalid donation request action' USING ERRCODE='22023';
  END IF;
  SELECT * INTO requested FROM public.donation_requests r WHERE r.id=request_id_arg FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF decision='SUBMIT' THEN
    IF actor<>requested.requester_id AND actor_role<>'ADMIN' THEN RETURN NULL; END IF;
    IF requested.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft requests can be submitted' USING ERRCODE='23514'; END IF;
    UPDATE public.donation_requests r SET status='PENDING',submitted_at=statement_timestamp(),updated_at=statement_timestamp()
    WHERE r.id=requested.id;
    result := jsonb_build_object('id',requested.id,'status','PENDING');
  ELSE
    IF actor=requested.requester_id THEN RAISE EXCEPTION 'Independent ADMIN approval is required' USING ERRCODE='42501'; END IF;
    IF requested.status<>'PENDING' THEN RAISE EXCEPTION 'Request is not awaiting approval' USING ERRCODE='23514'; END IF;
    IF decision='REJECT' THEN
      IF reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 1000 THEN
        RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE='22023';
      END IF;
      UPDATE public.donation_requests r SET status='REJECTED',rejected_by=actor,rejected_at=statement_timestamp(),
        decision_reason=btrim(reason),updated_at=statement_timestamp() WHERE r.id=requested.id;
      details := jsonb_build_object('reason',btrim(reason));
      result := jsonb_build_object('id',requested.id,'status','REJECTED','decision_reason',btrim(reason));
    ELSE
      starts_arg := coalesce(starts_arg,requested.starts_at);
      ends_arg := coalesce(ends_arg,requested.ends_at);
      IF fund IS NULL OR fund NOT IN ('RESTRICTED','UNRESTRICTED')
        OR coalesce(cardinality(audience_arg),0) NOT BETWEEN 1 AND 6
        OR NOT audience_arg <@ ARRAY['ADMIN','SUB_ADMIN','AGENT','SUB_AGENT','EMPLOYEE','MEMBER']
        OR array_position(audience_arg,NULL) IS NOT NULL
        OR (SELECT count(DISTINCT role) FROM unnest(audience_arg) role)<>cardinality(audience_arg)
        OR NOT isfinite(starts_arg) OR NOT isfinite(ends_arg) OR ends_arg<=starts_arg OR ends_arg<=statement_timestamp() THEN
        RAISE EXCEPTION 'An approved audience, classification and valid future end are required' USING ERRCODE='22023';
      END IF;
      SELECT f.id INTO image_id FROM public.donation_request_files f
      WHERE f.request_id=requested.id AND f.is_campaign_image ORDER BY f.created_at DESC LIMIT 1;
      INSERT INTO public.donation_campaigns(request_id,title,purpose,description,target_amount,starts_at,ends_at,image_file_id,
        created_by,approved_by,audience_roles,fund_classification)
      VALUES(requested.id,requested.title,requested.purpose,requested.description,requested.requested_amount,
        starts_arg,ends_arg,image_id,requested.requester_id,actor,audience_arg,fund)
      RETURNING id,status INTO campaign;
      UPDATE public.donation_requests r SET status='APPROVED',approved_by=actor,approved_at=statement_timestamp(),
        campaign_id=campaign.id,updated_at=statement_timestamp() WHERE r.id=requested.id;
      SELECT greatest(starts_arg,statement_timestamp())+make_interval(hours=>coalesce((
        SELECT s.setting_value::text::integer FROM public.broadcast_settings s WHERE s.setting_key='first_reminder_delay_hours'
      ),0)) INTO due_at;
      IF due_at<ends_arg THEN
        INSERT INTO public.broadcast_jobs(campaign_id,channel,scheduled_at,status) VALUES(campaign.id,'IN_APP',due_at,'SCHEDULED');
      END IF;
      details := jsonb_build_object('campaign_id',campaign.id,'audience_roles',audience_arg,
        'starts_at',starts_arg,'ends_at',ends_arg,'fund_classification',fund);
      result := jsonb_build_object('id',requested.id,'status','APPROVED','campaign_id',campaign.id,'campaign_status',campaign.status);
    END IF;
  END IF;
  INSERT INTO public.donation_broadcast_audit(actor_id,entity_type,entity_id,action,metadata)
  VALUES(actor,'DONATION_REQUEST',requested.id,decision,details);
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'MASTER17_' || decision,'DONATION_REQUEST',requested.id::text,details);
  RETURN result;
END
$$;


ALTER FUNCTION ghhf_broadcast.decide_request(actor uuid, session_id uuid, request_id_arg uuid, decision text, reason text, audience_arg text[], fund text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) OWNER TO ghhf_broadcast_owner;

--
-- Name: tick_in_app(); Type: FUNCTION; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

CREATE FUNCTION ghhf_broadcast.tick_in_app() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  scheduled record;
  message_title text;
  message_body text;
  changed integer;
  cycle_at timestamptz := statement_timestamp();
BEGIN
  IF NOT EXISTS (SELECT FROM public.internal_broadcast_control ctl WHERE ctl.id=1 AND ctl.enabled)
     OR NOT pg_try_advisory_xact_lock(4930063) THEN RETURN 0; END IF;
  WITH changed_states AS (
    UPDATE public.donation_campaigns c SET
      status=CASE WHEN c.ends_at<=cycle_at THEN 'EXPIRED' ELSE 'ACTIVE' END,updated_at=cycle_at
    WHERE (c.status IN ('APPROVED','ACTIVE','PAUSED') AND c.ends_at<=cycle_at)
       OR (c.status='APPROVED' AND c.fund_classification IS NOT NULL AND c.starts_at<=cycle_at AND c.ends_at>cycle_at)
    RETURNING c.id,c.status
  )
  INSERT INTO public.audit_logs(action,entity_type,entity_id,metadata)
  SELECT CASE WHEN status='ACTIVE' THEN 'MASTER17_ACTIVATE' ELSE 'MASTER17_EXPIRE' END,
         'DONATION_CAMPAIGN',id::text,'{}' FROM changed_states;
  UPDATE public.donation_requests r SET status=c.status,updated_at=cycle_at
  FROM public.donation_campaigns c WHERE c.request_id=r.id AND
    ((c.status='ACTIVE' AND r.status='APPROVED') OR
     (c.status='EXPIRED' AND r.status IN ('APPROVED','ACTIVE','PAUSED')));
  UPDATE public.broadcast_jobs j SET status='CANCELLED',updated_at=cycle_at
  FROM public.donation_campaigns c WHERE j.campaign_id=c.id AND c.status IN ('EXPIRED','CANCELLED','COMPLETED')
    AND j.channel='IN_APP' AND j.status IN ('SCHEDULED','PROCESSING','FAILED');
  UPDATE public.broadcast_jobs j SET status='SCHEDULED',locked_at=NULL,updated_at=cycle_at
  WHERE j.channel='IN_APP' AND j.status='PROCESSING' AND j.locked_at<cycle_at-interval '5 minutes';
  SELECT j.id AS job_id,c.id AS campaign_id,c.audience_roles,c.title,c.purpose,c.ends_at
    INTO scheduled FROM public.broadcast_jobs j JOIN public.donation_campaigns c ON c.id=j.campaign_id
    WHERE j.channel='IN_APP' AND j.status='SCHEDULED' AND j.scheduled_at<=cycle_at
      AND c.status='ACTIVE' AND c.fund_classification IS NOT NULL AND c.starts_at<=cycle_at AND c.ends_at>cycle_at
      AND public.qa_fixture_visible('campaign',c.id,false)
    ORDER BY j.scheduled_at,j.id LIMIT 1 FOR UPDATE OF j,c SKIP LOCKED;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT t.subject,t.body INTO message_title,message_body FROM public.broadcast_message_templates t
  WHERE t.template_key='DONATION_REMINDER' AND t.channel='IN_APP' AND t.active AND t.approved_at IS NOT NULL
  ORDER BY t.version DESC LIMIT 1;
  message_title := replace(replace(coalesce(message_title,'{{title}}'),'{{title}}',scheduled.title),'{{purpose}}',scheduled.purpose);
  message_body := replace(replace(coalesce(message_body,'{{title}}: {{purpose}}'),'{{title}}',scheduled.title),'{{purpose}}',scheduled.purpose);
  WITH delivered AS (
    INSERT INTO public.broadcast_deliveries(job_id,campaign_id,user_id,channel,status,provider_code,delivered_at)
    SELECT scheduled.job_id,scheduled.campaign_id,u.id,'IN_APP','DELIVERED','IN_APP',cycle_at
    FROM public.users u WHERE u.active AND u.role_code=ANY(scheduled.audience_roles)
      AND public.qa_fixture_visible('user',u.id,false)
      AND NOT EXISTS(SELECT FROM public.broadcast_deliveries d WHERE d.campaign_id=scheduled.campaign_id
        AND d.user_id=u.id AND d.channel='IN_APP' AND d.status='DELIVERED' AND d.delivered_at>cycle_at-interval '72 hours')
    ON CONFLICT(job_id,user_id,channel) DO NOTHING RETURNING id,campaign_id,user_id
  ), attempts AS (
    INSERT INTO public.broadcast_delivery_attempts(delivery_id,attempt_no,status,provider_code)
    SELECT id,1,'DELIVERED','IN_APP' FROM delivered
  )
  INSERT INTO public.in_app_notifications(delivery_id,campaign_id,user_id,title,message)
  SELECT id,campaign_id,user_id,message_title,message_body FROM delivered;
  GET DIAGNOSTICS changed=ROW_COUNT;
  UPDATE public.broadcast_jobs j SET status='COMPLETED',attempts=j.attempts+1,locked_at=NULL,completed_at=cycle_at,updated_at=cycle_at
  WHERE j.id=scheduled.job_id;
  INSERT INTO public.broadcast_jobs(campaign_id,channel,scheduled_at,status)
  SELECT scheduled.campaign_id,'IN_APP',cycle_at+interval '72 hours','SCHEDULED'
  WHERE cycle_at+interval '72 hours'<scheduled.ends_at AND NOT EXISTS(
    SELECT FROM public.broadcast_jobs j WHERE j.campaign_id=scheduled.campaign_id AND j.channel='IN_APP' AND j.status='SCHEDULED')
  ON CONFLICT(campaign_id,channel,scheduled_at) DO NOTHING;
  RETURN changed;
END
$$;


ALTER FUNCTION ghhf_broadcast.tick_in_app() OWNER TO ghhf_broadcast_owner;

--
-- Name: attach_collection_evidence(uuid, uuid, uuid, text, text, text, bytea); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.attach_collection_evidence(uuid, uuid, uuid, text, text, text, bytea) RETURNS jsonb
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT ghhf_finance.attach_evidence($1,$2,'collections',$3,$4,$5,$6,$7)
$_$;


ALTER FUNCTION ghhf_finance.attach_collection_evidence(uuid, uuid, uuid, text, text, text, bytea) OWNER TO ghhf_finance_owner;

--
-- Name: attach_deposit_evidence(uuid, uuid, uuid, uuid, text, text, text, bytea); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.attach_deposit_evidence(actor uuid, session_id uuid, agent uuid, deposit uuid, file_name text, media_type text, evidence_type text, content_bytes bytea) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  payment record;
  result record;
  digest_hex text;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.evidence.submit',agent,false);
  SELECT d.status,d.payment_method INTO payment FROM public.agent_deposits d
  WHERE d.id=deposit AND d.agent_id=agent FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF payment.status<>'SUBMITTED' THEN
    RAISE EXCEPTION 'Evidence requires a submitted deposit' USING ERRCODE='23514';
  END IF;
  IF evidence_type IS NULL OR (evidence_type<>payment.payment_method AND
    NOT (payment.payment_method='CHEQUE' AND evidence_type='CHEQUE_CLEARANCE'))
    OR file_name IS NULL OR length(btrim(file_name)) NOT BETWEEN 1 AND 255 OR file_name ~ '[[:cntrl:]/\\]'
    OR content_bytes IS NULL OR octet_length(content_bytes) NOT BETWEEN 1 AND 5242880
    OR NOT coalesce(CASE media_type
      WHEN 'application/pdf' THEN substring(content_bytes FROM 1 FOR 5)=decode('255044462d','hex')
      WHEN 'image/png' THEN substring(content_bytes FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex')
      WHEN 'image/jpeg' THEN substring(content_bytes FROM 1 FOR 3)=decode('ffd8ff','hex')
      ELSE false END,false) THEN
    RAISE EXCEPTION 'Invalid deposit evidence' USING ERRCODE='22023';
  END IF;
  digest_hex := encode(public.digest(content_bytes,'sha256'),'hex');
  INSERT INTO public.agent_deposit_evidence(deposit_id,evidence_kind,original_name,mime_type,file_data,sha256,uploaded_by)
  VALUES(deposit,evidence_type,btrim(file_name),media_type,content_bytes,digest_hex,actor)
  RETURNING id,evidence_kind,original_name,sha256 INTO result;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'AGENT_DEPOSIT_EVIDENCE_UPLOADED','agent_deposit',deposit::text,
    jsonb_build_object('evidence_id',result.id,'sha256',digest_hex));
  RETURN to_jsonb(result);
END
$$;


ALTER FUNCTION ghhf_finance.attach_deposit_evidence(actor uuid, session_id uuid, agent uuid, deposit uuid, file_name text, media_type text, evidence_type text, content_bytes bytea) OWNER TO ghhf_finance_owner;

--
-- Name: attach_evidence(uuid, uuid, text, uuid, text, text, text, bytea); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.attach_evidence(actor uuid, session_id uuid, kind text, record_id uuid, file_name text, media_type text, evidence_type text, content_bytes bytea) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  actor_role text;
  parent record;
  checked_type text;
  evidence record;
  digest_hex text;
BEGIN
  SELECT a.role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id) a;
  IF actor_role IS NULL OR (actor_role<>'ADMIN' AND NOT EXISTS (
    SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code='finance.evidence.submit'
  )) THEN
    RAISE EXCEPTION 'An active evidence submitter is required' USING ERRCODE='42501';
  END IF;
  IF kind='collections' THEN
    SELECT c.status,c.payment_method,c.created_by AS creator,c.collector_id AS participant,c.payer_id AS recipient
      INTO parent FROM public.financial_collections c WHERE c.id=record_id FOR UPDATE;
  ELSIF kind='donations' THEN
    SELECT d.status,d.payment_method,d.created_by AS creator,d.donor_user_id AS participant,NULL::uuid AS recipient
      INTO parent FROM public.financial_donations d WHERE d.id=record_id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Invalid record type' USING ERRCODE='22023';
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF actor_role IN ('AGENT','SUB_AGENT','MEMBER') AND
     actor IS DISTINCT FROM parent.creator AND actor IS DISTINCT FROM parent.participant AND actor IS DISTINCT FROM parent.recipient THEN
    RAISE EXCEPTION 'The evidence record is outside your scope' USING ERRCODE='42501';
  END IF;
  IF parent.status<>'PENDING' THEN
    RAISE EXCEPTION 'Evidence can only be attached to a pending record' USING ERRCODE='23514';
  END IF;
  checked_type := coalesce(evidence_type,parent.payment_method);
  IF checked_type IS NULL OR (checked_type<>parent.payment_method AND
    NOT (parent.payment_method='CHEQUE' AND checked_type='CHEQUE_CLEARANCE')) THEN
    RAISE EXCEPTION 'Evidence type must match the payment method' USING ERRCODE='22023';
  END IF;
  IF file_name IS NULL OR length(btrim(file_name)) NOT BETWEEN 1 AND 255 OR file_name ~ '[[:cntrl:]/\\]'
     OR content_bytes IS NULL OR octet_length(content_bytes) NOT BETWEEN 1 AND 5242880
     OR NOT coalesce(CASE media_type
       WHEN 'application/pdf' THEN substring(content_bytes FROM 1 FOR 5)=decode('255044462d','hex')
       WHEN 'image/png' THEN substring(content_bytes FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex')
       WHEN 'image/jpeg' THEN substring(content_bytes FROM 1 FOR 3)=decode('ffd8ff','hex')
       ELSE false END,false) THEN
    RAISE EXCEPTION 'Invalid evidence filename or file signature' USING ERRCODE='22023';
  END IF;
  digest_hex := encode(public.digest(content_bytes,'sha256'),'hex');
  INSERT INTO public.financial_evidence(entity_type,collection_id,donation_id,original_name,mime_type,
    file_data,file_size,sha256,uploaded_by,evidence_kind)
  VALUES(CASE WHEN kind='collections' THEN 'COLLECTION' ELSE 'DONATION' END,
    CASE WHEN kind='collections' THEN record_id END,CASE WHEN kind='donations' THEN record_id END,
    btrim(file_name),media_type,content_bytes,octet_length(content_bytes),digest_hex,actor,checked_type)
  RETURNING id,original_name,mime_type,file_size,sha256,created_at INTO evidence;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'FINANCIAL_EVIDENCE_UPLOADED',kind,record_id::text,jsonb_build_object('evidence_id',evidence.id,'sha256',digest_hex));
  RETURN to_jsonb(evidence);
END
$$;


ALTER FUNCTION ghhf_finance.attach_evidence(actor uuid, session_id uuid, kind text, record_id uuid, file_name text, media_type text, evidence_type text, content_bytes bytea) OWNER TO ghhf_finance_owner;

--
-- Name: authorize_agent_action(uuid, uuid, text, uuid, boolean); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.authorize_agent_action(actor uuid, session_id uuid, permission text, agent uuid, allow_self boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  actor_role text;
BEGIN
  SELECT role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id);
  IF actor_role IS NULL OR (actor_role<>'ADMIN' AND (
     NOT (actor_role IN ('SUB_ADMIN','EMPLOYEE') OR (allow_self AND actor_role='AGENT' AND actor=agent))
     OR NOT EXISTS(SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code=permission)
  )) THEN
    RAISE EXCEPTION 'An active authorized financial actor is required' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT FROM public.users u JOIN public.agent_profiles p ON p.user_id=u.id
    WHERE u.id=agent AND u.active AND u.role_code='AGENT') THEN
    RAISE EXCEPTION 'An active agent account is required' USING ERRCODE='23514';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(agent::text,210325));
END
$$;


ALTER FUNCTION ghhf_finance.authorize_agent_action(actor uuid, session_id uuid, permission text, agent uuid, allow_self boolean) OWNER TO ghhf_finance_owner;

--
-- Name: change_custody(uuid, uuid, uuid, uuid, text, uuid); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.change_custody(actor uuid, session_id uuid, agent uuid, collection uuid, exact_amount text, custody uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  result record;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.agent_funds.write',agent,custody IS NULL);
  IF custody IS NULL THEN
    IF exact_amount IS NULL OR exact_amount !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$'
      OR exact_amount::numeric<=0 OR collection IS NULL THEN
      RAISE EXCEPTION 'A posted collection and exact positive amount are required' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.agent_custody_records(agent_id,collection_id,amount,status,declared_by)
    VALUES(agent,collection,exact_amount::numeric,'DECLARED',actor)
    RETURNING id,agent_id,collection_id,amount,status,created_at INTO result;
  ELSE
    IF actor=agent THEN
      RAISE EXCEPTION 'Custody requires an independent confirmer' USING ERRCODE='42501';
    END IF;
    UPDATE public.agent_custody_records c SET status='CONFIRMED',confirmed_by=actor,confirmed_at=statement_timestamp()
    WHERE c.id=custody AND c.agent_id=agent AND c.status='DECLARED'
      AND c.declared_by IS NOT NULL AND c.declared_by<>actor
    RETURNING c.id,c.agent_id,c.amount,c.status,c.confirmed_by,c.confirmed_at INTO result;
    IF NOT FOUND THEN RAISE EXCEPTION 'Custody cannot be independently confirmed' USING ERRCODE='23514'; END IF;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,CASE WHEN custody IS NULL THEN 'AGENT_CUSTODY_DECLARED' ELSE 'AGENT_CUSTODY_CONFIRMED' END,
    'agent_custody_record',result.id::text,jsonb_build_object('agentId',agent,'amount',result.amount::text));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$_$;


ALTER FUNCTION ghhf_finance.change_custody(actor uuid, session_id uuid, agent uuid, collection uuid, exact_amount text, custody uuid) OWNER TO ghhf_finance_owner;

--
-- Name: change_pending_record(uuid, uuid, text, uuid, jsonb); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.change_pending_record(actor uuid, session_id uuid, kind text, record_id uuid, changes jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  collection public.financial_collections%ROWTYPE;
  donation public.financial_donations%ROWTYPE;
  result record;
  changed_amount numeric;
  changed_method text;
  changed_reference text;
  prior_status text;
  cap numeric;
  allowed text[];
  cancel_record boolean := changes IS NULL;
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF kind='collections' THEN
    SELECT * INTO collection FROM public.financial_collections c WHERE c.id=record_id FOR UPDATE;
    prior_status := collection.status;
    allowed := ARRAY['amount','payer_id','category','payment_method','payment_reference','collected_at','description'];
  ELSIF kind='donations' THEN
    SELECT * INTO donation FROM public.financial_donations d WHERE d.id=record_id FOR UPDATE;
    prior_status := donation.status;
    allowed := ARRAY['amount','donor_user_id','donor_name','purpose','payment_method','payment_reference','donated_at','notes'];
  ELSE
    RAISE EXCEPTION 'Invalid financial record type' USING ERRCODE='22023';
  END IF;
  IF prior_status IS NULL THEN RETURN NULL; END IF;
  IF prior_status<>'PENDING' THEN
    RAISE EXCEPTION 'Only pending records can be changed' USING ERRCODE='23514';
  END IF;
  IF cancel_record THEN
    IF kind='collections' THEN
      UPDATE public.financial_collections c SET status='CANCELLED',updated_at=statement_timestamp()
      WHERE c.id=record_id RETURNING c.id,c.reference,c.status INTO result;
    ELSE
      UPDATE public.financial_donations d SET status='CANCELLED',updated_at=statement_timestamp()
      WHERE d.id=record_id RETURNING d.id,d.reference,d.status INTO result;
    END IF;
    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
    VALUES(actor,upper(kind) || '_CANCELLED',kind,record_id::text,'{}');
    RETURN to_jsonb(result);
  END IF;
  IF jsonb_typeof(changes)<>'object' OR changes='{}' OR EXISTS (
    SELECT FROM jsonb_object_keys(changes) prop WHERE NOT prop=ANY(allowed)
  ) OR (changes ? 'amount' AND coalesce(changes->>'amount','') !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$') THEN
    RAISE EXCEPTION 'Unsupported financial changes or invalid exact amount' USING ERRCODE='22023';
  END IF;
  IF changes ?| ARRAY['amount','payment_method','payment_reference','payer_id','donor_name','donor_user_id','collected_at','donated_at']
    AND EXISTS(SELECT FROM public.financial_evidence e WHERE
      CASE WHEN kind='collections' THEN e.collection_id=record_id ELSE e.donation_id=record_id END)
  THEN
    RAISE EXCEPTION 'Payment details cannot change after evidence is attached' USING ERRCODE='23514';
  END IF;
  IF kind='collections' THEN
    collection := jsonb_populate_record(collection, changes);
    IF collection.payer_id IS NULL OR collection.payer_id=collection.collector_id
       OR collection.payer_id=collection.created_by OR nullif(btrim(collection.category),'') IS NULL
       OR collection.collected_at IS NULL OR length(collection.description)>2000 THEN
      RAISE EXCEPTION 'Invalid collection payer or details' USING ERRCODE='22023';
    END IF;
    changed_amount := collection.amount;
    changed_method := collection.payment_method;
    changed_reference := collection.payment_reference;
  ELSE
    donation := jsonb_populate_record(donation, changes);
    IF (donation.donor_user_id IS NULL AND nullif(btrim(donation.donor_name),'') IS NULL)
       OR nullif(btrim(donation.purpose),'') IS NULL OR donation.donated_at IS NULL OR length(donation.notes)>2000 THEN
      RAISE EXCEPTION 'Invalid donation donor or details' USING ERRCODE='22023';
    END IF;
    changed_amount := donation.amount;
    changed_method := donation.payment_method;
    changed_reference := donation.payment_reference;
  END IF;
  SELECT CASE WHEN kind='collections' THEN s.collection_limit ELSE s.donation_limit END INTO STRICT cap
  FROM public.financial_settings s WHERE s.id=1 FOR SHARE;
  IF changed_amount IS NULL OR changed_amount<=0 OR changed_amount>cap
     OR changed_method IS NULL OR changed_method NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED')
     OR NOT EXISTS (SELECT FROM public.financial_payment_methods p WHERE p.code=changed_method AND p.active AND p.manual_only)
     OR (changed_method<>'CASH' AND nullif(btrim(changed_reference),'') IS NULL)
     OR (changed_reference IS NOT NULL AND upper(btrim(changed_reference)) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$') THEN
    RAISE EXCEPTION 'Financial amount, method or reference is invalid' USING ERRCODE='22023';
  END IF;
  IF kind='collections' THEN
    UPDATE public.financial_collections c SET
      amount=collection.amount,payer_id=collection.payer_id,category=collection.category,
      payment_method=collection.payment_method,payment_reference=collection.payment_reference,
      collected_at=collection.collected_at,description=collection.description,updated_at=statement_timestamp()
    WHERE c.id=record_id RETURNING c.id,c.reference,c.status,c.amount,c.currency,c.updated_at INTO result;
  ELSE
    UPDATE public.financial_donations d SET
      amount=donation.amount,donor_user_id=donation.donor_user_id,donor_name=donation.donor_name,
      purpose=donation.purpose,payment_method=donation.payment_method,payment_reference=donation.payment_reference,
      donated_at=donation.donated_at,notes=donation.notes,updated_at=statement_timestamp()
    WHERE d.id=record_id RETURNING d.id,d.reference,d.status,d.amount,d.currency,d.updated_at INTO result;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,upper(kind) || '_UPDATED',kind,record_id::text,
         jsonb_build_object('fields',ARRAY(SELECT jsonb_object_keys(changes))));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$_$;


ALTER FUNCTION ghhf_finance.change_pending_record(actor uuid, session_id uuid, kind text, record_id uuid, changes jsonb) OWNER TO ghhf_finance_owner;

--
-- Name: classify_legacy_campaign(uuid, uuid, uuid, text, text); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.classify_legacy_campaign(actor uuid, session_id uuid, campaign uuid, fund text, reason text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF fund IS NULL OR fund NOT IN ('RESTRICTED','UNRESTRICTED')
     OR reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Classification and reason are required' USING ERRCODE='22023';
  END IF;
  UPDATE public.donation_campaigns c SET fund_classification=fund
  WHERE c.id=campaign AND c.fund_classification IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.campaign_classification_history(campaign_id,classification,actor_id,reason)
  VALUES(campaign,fund,actor,btrim(reason));
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'CAMPAIGN_LEGACY_CLASSIFIED','DONATION_CAMPAIGN',campaign::text,
    jsonb_build_object('fund_classification',fund,'reason',btrim(reason)));
  RETURN true;
END
$$;


ALTER FUNCTION ghhf_finance.classify_legacy_campaign(actor uuid, session_id uuid, campaign uuid, fund text, reason text) OWNER TO ghhf_finance_owner;

--
-- Name: review_deposit(uuid, uuid, uuid, uuid, boolean, boolean, text); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.review_deposit(actor uuid, session_id uuid, agent uuid, deposit uuid, reconcile boolean, cheque_confirmed boolean, review_reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  payment public.agent_deposits%ROWTYPE;
  custody record;
  accounts record;
  result record;
  total_remaining numeric;
  available numeric;
  applied numeric;
  posted_transaction uuid;
  posted_journal uuid;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.reconciliation.verify',agent,false);
  IF reconcile IS NULL OR length(review_reason)>500 THEN RAISE EXCEPTION 'Invalid deposit review' USING ERRCODE='22023'; END IF;
  SELECT * INTO payment FROM public.agent_deposits d WHERE d.id=deposit AND d.agent_id=agent FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF payment.submitted_by IS NULL OR actor=payment.submitted_by OR (reconcile AND actor=payment.verified_by) THEN
    RAISE EXCEPTION 'Independent deposit review is required' USING ERRCODE='42501';
  END IF;
  IF (NOT reconcile AND payment.status<>'SUBMITTED') OR
     (reconcile AND (payment.status<>'VERIFIED' OR payment.verified_by IS NULL)) THEN
    RAISE EXCEPTION 'Deposit status does not permit this review' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT FROM public.financial_payment_methods p WHERE p.code=payment.payment_method AND p.active AND p.manual_only)
     OR NOT EXISTS (SELECT FROM public.financial_reference_registry r WHERE r.namespace='agent-deposit'
       AND r.source_table='agent_deposits' AND r.source_id=deposit AND r.method=payment.payment_method
       AND r.reference=upper(btrim(payment.reference_number)))
     OR NOT EXISTS (SELECT FROM public.agent_deposit_evidence e WHERE e.deposit_id=deposit AND e.evidence_kind=payment.payment_method)
     OR (payment.payment_method='CHEQUE' AND (
       (NOT reconcile AND cheque_confirmed IS DISTINCT FROM true) OR (reconcile AND payment.cheque_cleared_at IS NULL)
       OR NOT EXISTS (SELECT FROM public.agent_deposit_evidence e WHERE e.deposit_id=deposit AND e.evidence_kind='CHEQUE_CLEARANCE')
     )) THEN
    RAISE EXCEPTION 'Approved method, payment reference and applicable deposit evidence are required' USING ERRCODE='23514';
  END IF;
  IF NOT reconcile THEN
    UPDATE public.agent_deposits d SET status='VERIFIED',verified_by=actor,
      reason=review_reason,cheque_cleared_at=CASE WHEN payment.payment_method='CHEQUE' THEN statement_timestamp() END
    WHERE d.id=deposit RETURNING d.id,d.agent_id,d.amount,d.status,d.verified_by INTO result;
  ELSE
    PERFORM 1 FROM public.financial_settings s WHERE s.id=1 AND s.internal_finance_enabled AND s.live_finance_enabled FOR SHARE;
    IF NOT FOUND OR NOT EXISTS(SELECT FROM public.feature_flags f WHERE f.code='LIVE_FINANCE' AND f.enabled)
       OR NOT EXISTS(SELECT FROM public.feature_flags f WHERE f.code='PAYMENT_GATEWAY' AND NOT f.enabled) THEN
      RAISE EXCEPTION 'Authorized internal financial posting is locked' USING ERRCODE='23514';
    END IF;
    SELECT q.bank_id,q.receivable_id INTO accounts FROM public.agent_account_config q
    JOIN public.financial_accounts b ON b.id=q.bank_id AND b.code='1002' AND b.active AND b.account_type='BANK'
    JOIN public.financial_accounts r ON r.id=q.receivable_id AND r.code='1003' AND r.active AND r.account_type='AGENT_RECEIVABLE'
    WHERE q.id=1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approved deposit posting accounts are unavailable' USING ERRCODE='23514'; END IF;
    total_remaining := payment.amount;
    FOR custody IN
      SELECT c.id,c.amount FROM public.agent_custody_records c
      WHERE c.agent_id=agent AND c.status='CONFIRMED' AND c.declared_by IS NOT NULL ORDER BY c.created_at,c.id FOR UPDATE
    LOOP
      SELECT custody.amount-coalesce(sum(a.amount),0) INTO available FROM public.agent_deposit_allocations a WHERE a.custody_id=custody.id;
      IF available<=0 THEN CONTINUE; END IF;
      applied := least(available,total_remaining);
      INSERT INTO public.agent_deposit_allocations(deposit_id,custody_id,amount,created_by) VALUES(deposit,custody.id,applied,actor);
      IF applied=available THEN UPDATE public.agent_custody_records c SET status='RECONCILED' WHERE c.id=custody.id; END IF;
      total_remaining := total_remaining-applied;
      EXIT WHEN total_remaining=0;
    END LOOP;
    IF total_remaining<>0 THEN RAISE EXCEPTION 'Insufficient confirmed custody' USING ERRCODE='23514'; END IF;
    INSERT INTO public.financial_transactions(transaction_identifier,record_type,deposit_id,amount,status,posting_actor,posted_at)
    VALUES('DEP-' || deposit::text,'AGENT_DEPOSIT',deposit,payment.amount,'POSTED',actor,statement_timestamp()) RETURNING id INTO posted_transaction;
    INSERT INTO public.financial_journals(journal_identifier,transaction_id,posting_date,accounting_classification,status,posting_actor)
    VALUES('JRN-DEP-' || deposit::text,posted_transaction,current_date,'AGENT_DEPOSIT_RECONCILIATION','DRAFT',actor) RETURNING id INTO posted_journal;
    INSERT INTO public.financial_journal_lines(journal_id,account_id,side,amount)
    VALUES(posted_journal,accounts.bank_id,'DEBIT',payment.amount),(posted_journal,accounts.receivable_id,'CREDIT',payment.amount);
    UPDATE public.financial_journals j SET status='POSTED',posted_at=statement_timestamp() WHERE j.id=posted_journal;
    UPDATE public.agent_deposits d SET status='RECONCILED',reconciled_by=actor,reconciled_at=statement_timestamp()
    WHERE d.id=deposit RETURNING d.id,d.agent_id,d.amount,d.status,d.reconciled_at INTO result;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,CASE WHEN reconcile THEN 'AGENT_DEPOSIT_RECONCILED' ELSE 'AGENT_DEPOSIT_VERIFIED' END,
    'agent_deposit',deposit::text,jsonb_build_object('agentId',agent));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$$;


ALTER FUNCTION ghhf_finance.review_deposit(actor uuid, session_id uuid, agent uuid, deposit uuid, reconcile boolean, cheque_confirmed boolean, review_reason text) OWNER TO ghhf_finance_owner;

--
-- Name: review_record(uuid, uuid, text, uuid, text, text, boolean); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.review_record(actor uuid, session_id uuid, kind text, record_id uuid, action text, reason text, cheque_confirmed boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  actor_role text;
  record_kind text;
  permission text;
  payment record;
  next_status text;
  updated record;
  accounting record;
  mapping record;
  actual_credit uuid;
  actual_debit uuid;
  campaign_fund text;
  collector_role text;
  collector_active boolean;
  transaction_id uuid;
  journal_id uuid;
  journal_reference text;
  approval_time timestamptz := statement_timestamp();
  v_queue_id uuid;
BEGIN
  IF kind IS NULL OR kind NOT IN ('collections','donations') OR action IS NULL OR action NOT IN ('verify','approve','reject') THEN
    RAISE EXCEPTION 'Invalid financial review operation' USING ERRCODE='22023';
  END IF;
  record_kind := CASE WHEN kind='collections' THEN 'COLLECTION' ELSE 'DONATION' END;
  permission := 'finance.' || lower(record_kind) || '.' || action;
  SELECT a.role_code INTO actor_role FROM ghhf_auth.session_actor(actor,session_id) a;
  IF actor_role IS NULL OR (
    actor_role<>'ADMIN' AND (
      actor_role NOT IN ('EMPLOYEE','SUB_ADMIN') OR NOT EXISTS (
        SELECT FROM public.user_permissions p WHERE p.user_id=actor AND
          (p.permission_code=permission OR
           (action IN ('verify','approve') AND p.permission_code='finance.transactions.' || action))
      )
    )
  ) THEN
    RAISE EXCEPTION 'An active authorized financial reviewer is required' USING ERRCODE='42501';
  END IF;
  IF kind='collections' THEN
    SELECT c.reference,c.amount,c.status,c.created_by,c.verified_by,c.payment_method,c.cheque_cleared_at,c.payment_reference,
           c.collector_id,NULL::uuid AS campaign_id,u.full_name::text AS recipient
    INTO payment
    FROM public.financial_collections c LEFT JOIN public.users u ON u.id=c.payer_id
    WHERE c.id=record_id FOR UPDATE OF c;
  ELSE
    SELECT d.reference,d.amount,d.status,d.created_by,d.verified_by,d.payment_method,d.cheque_cleared_at,d.payment_reference,
           NULL::uuid AS collector_id,d.campaign_id,coalesce(d.donor_name,u.full_name)::text AS recipient
    INTO payment
    FROM public.financial_donations d LEFT JOIN public.users u ON u.id=d.donor_user_id
    WHERE d.id=record_id FOR UPDATE OF d;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF action='reject' AND (reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500) THEN
    RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE='22023';
  END IF;
  IF actor=payment.created_by
 OR (action='approve' AND kind='collections' AND (actor_role IS DISTINCT FROM 'ADMIN' OR payment.created_by IS NULL))
 OR (action='approve' AND kind='donations' AND actor=payment.verified_by) THEN
    RAISE EXCEPTION 'An independent financial reviewer is required' USING ERRCODE='42501';
  END IF;
  IF (action='verify' AND payment.status<>'PENDING') OR (action='approve' AND payment.status<>'VERIFIED')
     OR (action='reject' AND payment.status NOT IN ('PENDING','VERIFIED')) THEN
    RAISE EXCEPTION 'Financial record status changed or cannot be reviewed' USING ERRCODE='23514';
  END IF;
  IF action<>'reject' THEN
    IF nullif(btrim(payment.recipient),'') IS NULL OR NOT EXISTS (
      SELECT FROM public.financial_payment_methods m WHERE m.code=payment.payment_method AND m.active AND m.manual_only
    ) THEN
      RAISE EXCEPTION 'A receipt recipient and active manual payment method are required' USING ERRCODE='23514';
    END IF;
    IF payment.payment_method<>'CASH' AND (
      upper(btrim(coalesce(payment.payment_reference,''))) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$' OR NOT EXISTS (
        SELECT FROM public.financial_reference_registry r WHERE r.namespace='financial-payment'
          AND r.method=payment.payment_method AND r.reference=upper(btrim(payment.payment_reference))
          AND r.source_id=record_id AND r.source_table=CASE WHEN kind='collections' THEN 'financial_collections' ELSE 'financial_donations' END
      )
    ) THEN
      RAISE EXCEPTION 'The normalized payment reference is missing or invalid' USING ERRCODE='23514';
    END IF;
    IF NOT EXISTS (
      SELECT FROM public.financial_evidence e WHERE
        CASE WHEN kind='collections' THEN e.collection_id=record_id ELSE e.donation_id=record_id END
        AND e.evidence_kind=payment.payment_method
    ) OR (payment.payment_method='CHEQUE' AND (
      (action='verify' AND cheque_confirmed IS DISTINCT FROM true) OR
      (action='approve' AND payment.cheque_cleared_at IS NULL) OR NOT EXISTS (
        SELECT FROM public.financial_evidence e WHERE
          CASE WHEN kind='collections' THEN e.collection_id=record_id ELSE e.donation_id=record_id END
          AND e.evidence_kind='CHEQUE_CLEARANCE'
      )
    )) THEN
      RAISE EXCEPTION 'Supporting evidence and applicable verified cheque clearance are required' USING ERRCODE='23514';
    END IF;
  END IF;
  next_status := CASE action WHEN 'verify' THEN 'VERIFIED' WHEN 'approve' THEN 'APPROVED' ELSE 'REJECTED' END;
  IF action='approve' THEN
    IF payment.verified_by IS NULL THEN
      RAISE EXCEPTION 'The independent verification actor is missing' USING ERRCODE='23514';
    END IF;
    SELECT s.internal_finance_enabled,s.live_finance_enabled,s.receipt_prefix INTO accounting
    FROM public.financial_settings s WHERE s.id=1 FOR SHARE;
    IF NOT FOUND OR accounting.internal_finance_enabled IS DISTINCT FROM true
       OR accounting.live_finance_enabled IS DISTINCT FROM true
       OR NOT EXISTS (SELECT FROM public.feature_flags f WHERE f.code='LIVE_FINANCE' AND f.enabled)
       OR NOT EXISTS (SELECT FROM public.feature_flags f WHERE f.code='PAYMENT_GATEWAY' AND NOT f.enabled) THEN
      RAISE EXCEPTION 'Authorized internal financial posting is locked' USING ERRCODE='23514';
    END IF;
    IF payment.campaign_id IS NOT NULL THEN
      SELECT c.fund_classification INTO campaign_fund FROM public.donation_campaigns c WHERE c.id=payment.campaign_id;
      IF campaign_fund IS NULL THEN RAISE EXCEPTION 'Campaign fund classification is required' USING ERRCODE='23514'; END IF;
    END IF;
    SELECT m.debit_account_id,m.credit_account_id INTO mapping
    FROM public.financial_account_mappings m
    JOIN public.financial_accounts d ON d.id=m.debit_account_id AND d.active
    JOIN public.financial_accounts c ON c.id=m.credit_account_id AND c.active
    WHERE m.record_type=record_kind AND m.category=CASE WHEN payment.campaign_id IS NOT NULL THEN '__CAMPAIGN__' ELSE '__DEFAULT__' END
      AND m.payment_method=payment.payment_method AND m.active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approved posting mapping is unavailable' USING ERRCODE='23514'; END IF;
    actual_debit := mapping.debit_account_id;
    actual_credit := mapping.credit_account_id;
    IF campaign_fund='RESTRICTED' THEN
      SELECT a.id INTO actual_credit FROM public.financial_accounts a WHERE a.code='2002' AND a.account_type='LIABILITY' AND a.active;
    END IF;
    IF kind='collections' AND payment.payment_method='CASH' THEN
      SELECT u.role_code,u.active INTO collector_role,collector_active FROM public.users u WHERE u.id=payment.collector_id;
      IF collector_role='SUB_AGENT' OR (collector_role='AGENT' AND NOT collector_active) THEN
        RAISE EXCEPTION 'Cash collection requires an eligible collector' USING ERRCODE='23514';
      END IF;
      IF collector_role='AGENT' THEN
        SELECT a.id INTO actual_debit FROM public.agent_account_config q
        JOIN public.financial_accounts a ON a.id=q.receivable_id AND a.active AND a.account_type='AGENT_RECEIVABLE'
        WHERE q.id=1;
      END IF;
    END IF;
    IF actual_credit IS NULL OR actual_debit IS NULL OR actual_credit=actual_debit THEN
      RAISE EXCEPTION 'Approved posting accounts are unavailable' USING ERRCODE='23514';
    END IF;
    INSERT INTO public.financial_transactions(transaction_identifier,record_type,collection_id,donation_id,
      amount,status,posting_actor,posted_at)
    VALUES(left(record_kind,3) || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
      record_kind,CASE WHEN kind='collections' THEN record_id END,CASE WHEN kind='donations' THEN record_id END,
      payment.amount,'POSTED',actor,approval_time) RETURNING id INTO transaction_id;
    journal_reference := 'JRN-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
    INSERT INTO public.financial_journals(journal_identifier,transaction_id,posting_date,accounting_classification,status,posting_actor)
    VALUES(journal_reference,transaction_id,current_date,record_kind || '_APPROVAL','DRAFT',actor) RETURNING id INTO journal_id;
    INSERT INTO public.financial_journal_lines(journal_id,account_id,side,amount,line_memo)
    VALUES(journal_id,actual_debit,'DEBIT',payment.amount,payment.reference || ' approved posting'),
          (journal_id,actual_credit,'CREDIT',payment.amount,payment.reference || ' approved posting');
    UPDATE public.financial_journals j SET status='POSTED',posted_at=approval_time WHERE j.id=journal_id;
    INSERT INTO public.financial_receipts(receipt_number,transaction_id,recipient_name,amount,payment_method,transaction_date,approval_date)
    VALUES(accounting.receipt_prefix || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
      transaction_id,payment.recipient,payment.amount,payment.payment_method,current_date,approval_time);
  END IF;

  IF kind='collections' THEN
    UPDATE public.financial_collections c SET status=next_status,updated_at=approval_time,
      verified_by=CASE WHEN action='verify' THEN actor ELSE c.verified_by END,
      verified_at=CASE WHEN action='verify' THEN approval_time ELSE c.verified_at END,
      approved_by=CASE WHEN action='approve' THEN actor ELSE c.approved_by END,
      approved_at=CASE WHEN action='approve' THEN approval_time ELSE c.approved_at END,
      rejected_by=CASE WHEN action='reject' THEN actor ELSE c.rejected_by END,
      rejected_at=CASE WHEN action='reject' THEN approval_time ELSE c.rejected_at END,
      review_reason=CASE WHEN action='reject' THEN btrim(reason) END,
      cheque_cleared_at=CASE WHEN action='verify' AND payment.payment_method='CHEQUE' THEN approval_time ELSE c.cheque_cleared_at END
    WHERE c.id=record_id RETURNING c.id,c.reference,c.status,c.review_reason,c.updated_at INTO updated;

    -- Automatic incentive posting: process queued incentive calculation after collection approval
    IF action='approve' THEN
      SELECT id INTO v_queue_id
      FROM public.incentive_calculation_queue
      WHERE trigger_type='COLLECTION_APPROVAL'
        AND source_entity_id=record_id
        AND status='QUEUED'
      ORDER BY created_at DESC
      LIMIT 1;
      IF v_queue_id IS NOT NULL THEN
        PERFORM public.process_incentive_calculation(v_queue_id);
      END IF;
    END IF;
  ELSE
    UPDATE public.financial_donations d SET status=next_status,updated_at=approval_time,
      verified_by=CASE WHEN action='verify' THEN actor ELSE d.verified_by END,
      verified_at=CASE WHEN action='verify' THEN approval_time ELSE d.verified_at END,
      approved_by=CASE WHEN action='approve' THEN actor ELSE d.approved_by END,
      approved_at=CASE WHEN action='approve' THEN approval_time ELSE d.approved_at END,
      rejected_by=CASE WHEN action='reject' THEN actor ELSE d.rejected_by END,
      rejected_at=CASE WHEN action='reject' THEN approval_time ELSE d.rejected_at END,
      review_reason=CASE WHEN action='reject' THEN btrim(reason) END,
      cheque_cleared_at=CASE WHEN action='verify' AND payment.payment_method='CHEQUE' THEN approval_time ELSE d.cheque_cleared_at END
    WHERE d.id=record_id RETURNING d.id,d.reference,d.status,d.review_reason,d.updated_at INTO updated;
  END IF;
  INSERT INTO public.financial_review_history(record_type,record_id,action,actor_id,reason)
  VALUES(record_kind,record_id,upper(action),actor,reason);
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,upper(kind) || '_' || upper(action),kind,record_id::text,jsonb_build_object('reason',reason));
  RETURN to_jsonb(updated) || jsonb_strip_nulls(jsonb_build_object('transaction_id',transaction_id,'journal_id',journal_id));
END
$_$;


ALTER FUNCTION ghhf_finance.review_record(actor uuid, session_id uuid, kind text, record_id uuid, action text, reason text, cheque_confirmed boolean) OWNER TO ghhf_finance_owner;

--
-- Name: set_employee_permission(uuid, uuid, uuid, text, text, boolean); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.set_employee_permission(actor uuid, session_id uuid, employee uuid, permission text, change_reason text, grant_permission boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  changed record;
  action text;
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF grant_permission IS NULL OR change_reason IS NULL OR length(btrim(change_reason)) NOT BETWEEN 1 AND 500
     OR permission IS NULL OR left(permission,8)<>'finance.'
     OR NOT EXISTS (SELECT FROM public.permissions p WHERE p.code=permission)
     OR NOT EXISTS (SELECT FROM public.users u WHERE u.id=employee AND u.role_code='EMPLOYEE'
                    AND (NOT grant_permission OR u.active)) THEN
    RAISE EXCEPTION 'An eligible employee, registered financial permission and reason are required' USING ERRCODE='22023';
  END IF;
  IF grant_permission THEN
    action := 'GRANT';
    INSERT INTO public.user_permissions(user_id,permission_code,granted_by)
    VALUES(employee,permission,actor) ON CONFLICT DO NOTHING
    RETURNING user_id,permission_code,granted_by,granted_at INTO changed;
  ELSE
    action := 'REVOKE';
    DELETE FROM public.user_permissions p WHERE p.user_id=employee AND p.permission_code=permission
    RETURNING user_id,permission_code,granted_by,granted_at INTO changed;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.permission_history(user_id,permission_code,action,changed_by,reason)
  VALUES(employee,permission,action,actor,btrim(change_reason));
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,CASE WHEN grant_permission THEN 'FINANCIAL_PERMISSION_GRANTED' ELSE 'FINANCIAL_PERMISSION_REVOKED' END,
         'user_permission',employee::text,jsonb_build_object('permission_code',permission,'reason',btrim(change_reason)));
  RETURN to_jsonb(changed);
END
$$;


ALTER FUNCTION ghhf_finance.set_employee_permission(actor uuid, session_id uuid, employee uuid, permission text, change_reason text, grant_permission boolean) OWNER TO ghhf_finance_owner;

--
-- Name: submit_agent_collection(uuid, uuid, text, jsonb); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.submit_agent_collection(actor uuid, sid uuid, k text, b jsonb) RETURNS TABLE(body jsonb, replay boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
DECLARE
 r text; parent uuid; payer uuid:=(b->>'payer')::uuid; meth text:=b->>'method';
 ref text:=nullif(btrim(b->>'reference'),''); paid timestamptz:=(b->>'paid')::timestamptz;
 v numeric:=(b->>'amount')::numeric; cfg record; prior record; item record;
 h text:=encode(sha256(convert_to(b::text,'UTF8')),'hex');
 ev bytea:=decode(b->>'evidence','base64'); pic bytea:=decode(b->>'photo','base64');
 mime text:=b->>'mime'; op constant text:='agent.collections.submit';
BEGIN
 SELECT a.role_code INTO r FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code IN ('AGENT','SUB_AGENT');
 IF r IS NULL THEN RAISE EXCEPTION 'Collector session required' USING ERRCODE='42501'; END IF;
 IF k IS NULL OR length(k) NOT BETWEEN 8 AND 128 OR b IS NULL THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 INSERT INTO public.financial_idempotency(actor_id,idempotency_key,operation,request_hash) VALUES(actor,k,op,h)
 ON CONFLICT(actor_id,idempotency_key) DO NOTHING;
 IF NOT FOUND THEN
   SELECT * INTO prior FROM public.financial_idempotency WHERE actor_id=actor AND idempotency_key=k;
   IF prior.operation IS DISTINCT FROM op OR prior.request_hash IS DISTINCT FROM h OR prior.response_status IS DISTINCT FROM 201 OR prior.response_body IS NULL THEN
    RAISE EXCEPTION 'Idempotency conflict' USING ERRCODE='P4090'; END IF;
   RETURN QUERY SELECT prior.response_body,true; RETURN;
 END IF;
 SELECT ap.parent_agent_id INTO parent FROM public.agent_profiles ap WHERE ap.user_id=actor;
 IF NOT FOUND OR (r='SUB_AGENT' AND NOT EXISTS(SELECT FROM public.users u WHERE u.id=parent AND u.active AND u.role_code='AGENT')) THEN RAISE EXCEPTION 'Collector profile required' USING ERRCODE='42501'; END IF;
 IF payer IS NOT NULL AND NOT EXISTS(
 SELECT FROM ghhf_auth.agent_directory(actor,sid) d JOIN public.users u ON u.id=d.member_id
 JOIN public.agent_profiles ap ON ap.user_id=coalesce(d.registered_via_sub_agent_id,d.registered_via_agent_id)
 WHERE u.id=payer AND u.active AND u.role_code='MEMBER' AND (ap.user_id=actor OR (r='AGENT' AND ap.parent_agent_id=actor))
 ) THEN RAISE EXCEPTION 'Payer outside scope' USING ERRCODE='42501'; END IF;
 SELECT currency,collection_limit INTO cfg FROM public.financial_settings WHERE id=1 AND internal_finance_enabled;
 IF NOT FOUND OR meth IS NULL OR meth NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED') OR NOT EXISTS(SELECT FROM public.financial_payment_methods WHERE code=meth AND active AND manual_only) THEN RAISE EXCEPTION 'Manual finance unavailable' USING ERRCODE='P4091'; END IF;
 IF v IS NULL OR v<=0 OR v>cfg.collection_limit OR scale(v)>2 OR paid IS NULL OR NOT isfinite(paid) OR paid>clock_timestamp()
 OR nullif(btrim(b->>'category'),'') IS NULL OR length(b->>'category')>80 OR length(b->>'description')>2000
 OR (payer IS NULL AND (nullif(btrim(b->>'external'),'') IS NULL OR length(b->>'external')>150))
 OR (meth<>'CASH' AND ref IS NULL) OR upper(ref) !~ '^[A-Z0-9][A-Z0-9 ._/-]{0,119}$'
 THEN RAISE EXCEPTION 'Invalid submission' USING ERRCODE='22023'; END IF;
 IF ev IS NULL OR length(ev) NOT BETWEEN 1 AND 2625000 OR nullif(btrim(b->>'name'),'') IS NULL OR length(b->>'name')>255
 OR NOT coalesce((mime='application/pdf' AND substring(ev FROM 1 FOR 5)=decode('255044462d','hex')) OR (mime IN ('image/jpeg','image/png') AND public.is_collection_image(mime,ev)),false)
 OR (pic IS NOT NULL AND (length(pic)>2625000 OR public.is_collection_image(b->>'photoMime',pic) IS NOT TRUE))
 THEN RAISE EXCEPTION 'Invalid evidence' USING ERRCODE='22023'; END IF;
 IF pic IS NULL AND NOT EXISTS(SELECT FROM public.member_kyc_documents m WHERE m.user_id=payer AND m.document_type='PHOTOGRAPH' AND m.status='APPROVED' AND public.is_collection_image(m.mime_type,m.file_data)) THEN RAISE EXCEPTION 'Payer photograph required' USING ERRCODE='P4001'; END IF;
 PERFORM set_config('r11.session',sid::text,true);
 INSERT INTO public.financial_collections(reference,collector_id,payer_id,donor_name,amount,currency,category,payment_method,payment_reference,collected_at,description,created_by,status)
 VALUES('COL-'||upper(left(replace(gen_random_uuid()::text,'-',''),20)),actor,payer,CASE WHEN payer IS NULL THEN b->>'external' END,v,cfg.currency,b->>'category',meth,ref,paid,b->>'description',actor,'PENDING')
 RETURNING id,reference,status,amount::text,currency INTO item;
 INSERT INTO public.financial_evidence(entity_type,collection_id,original_name,mime_type,file_data,file_size,sha256,uploaded_by,evidence_kind)
 VALUES('COLLECTION',item.id,b->>'name',mime,ev,length(ev),encode(sha256(ev),'hex'),actor,meth);
 IF pic IS NOT NULL THEN
 INSERT INTO public.agent_collection_photo_intake(collection_id,uploaded_by,mime_type,file_data,sha256)
 VALUES(item.id,actor,b->>'photoMime',pic,encode(sha256(pic),'hex')); END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES(actor,'COLLECTIONS_CREATED','collections',item.id,jsonb_build_object('parent_agent_id',parent,'source','agent_submission'));
 UPDATE public.financial_idempotency SET response_status=201,response_body=to_jsonb(item) WHERE actor_id=actor AND idempotency_key=k;
 RETURN QUERY SELECT to_jsonb(item),false;
END $_$;


ALTER FUNCTION ghhf_finance.submit_agent_collection(actor uuid, sid uuid, k text, b jsonb) OWNER TO ghhf_finance_owner;

--
-- Name: submit_deposit(uuid, uuid, uuid, text, text, text); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.submit_deposit(actor uuid, session_id uuid, agent uuid, exact_amount text, method text, payment_ref text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  result record;
  deposit_amount numeric;
  eligible numeric;
BEGIN
  PERFORM ghhf_finance.authorize_agent_action(actor,session_id,'finance.agent_funds.write',agent,false);
  IF exact_amount IS NULL OR exact_amount !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$' OR exact_amount::numeric<=0
     OR method IS NULL OR method NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED')
     OR NOT EXISTS(SELECT FROM public.financial_payment_methods p WHERE p.code=method AND p.active AND p.manual_only)
     OR payment_ref IS NULL OR length(btrim(payment_ref))>120 OR upper(btrim(payment_ref)) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$' THEN
    RAISE EXCEPTION 'Invalid deposit amount, method or reference' USING ERRCODE='22023';
  END IF;
  deposit_amount := exact_amount::numeric;
  SELECT coalesce((SELECT sum(c.amount) FROM public.agent_custody_records c WHERE c.agent_id=agent
    AND c.status IN ('CONFIRMED','DEPOSITED','RECONCILED')),0) -
    coalesce((SELECT sum(d.amount) FROM public.agent_deposits d WHERE d.agent_id=agent
    AND d.status IN ('SUBMITTED','VERIFIED','RECONCILED')),0) INTO eligible;
  IF deposit_amount>eligible THEN RAISE EXCEPTION 'Deposit exceeds eligible outstanding custody' USING ERRCODE='23514'; END IF;
  INSERT INTO public.agent_deposits(agent_id,amount,payment_method,reference_number,status,submitted_at,submitted_by)
  VALUES(agent,deposit_amount,method,btrim(payment_ref),'SUBMITTED',statement_timestamp(),actor)
  RETURNING id,agent_id,amount,payment_method,reference_number,status,submitted_at INTO result;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'AGENT_DEPOSIT_SUBMITTED','agent_deposit',result.id::text,jsonb_build_object('agentId',agent,'amount',exact_amount));
  RETURN to_jsonb(result) || jsonb_build_object('amount',result.amount::text);
END
$_$;


ALTER FUNCTION ghhf_finance.submit_deposit(actor uuid, session_id uuid, agent uuid, exact_amount text, method text, payment_ref text) OWNER TO ghhf_finance_owner;

--
-- Name: submit_record(uuid, uuid, text, jsonb, text, text); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.submit_record(actor uuid, session_id uuid, kind text, payload jsonb, request_key text, request_hash text) RETURNS TABLE(body jsonb, replay boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  amount_value numeric;
  payment_method text := payload->>'payment_method';
  payment_reference text := nullif(btrim(payload->>'payment_reference'),'');
  campaign uuid := (payload->>'campaign_id')::uuid;
  payer uuid := (payload->>'payer_id')::uuid;
  collector uuid := coalesce((payload->>'collector_id')::uuid,actor);
  previous public.financial_idempotency%ROWTYPE;
  config public.financial_settings%ROWTYPE;
  created record;
  operation_name text := kind || '.create';
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF kind IS NULL OR kind NOT IN ('collections','donations') THEN
    RAISE EXCEPTION 'Invalid financial record type' USING ERRCODE='22023';
  END IF;
  IF request_key IS NOT NULL THEN
    IF length(request_key) NOT BETWEEN 8 AND 128 OR request_hash IS NULL OR request_hash !~ '^[a-f0-9]{64}$' THEN
      RAISE EXCEPTION 'Invalid idempotency key or digest' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.financial_idempotency(actor_id,idempotency_key,operation,request_hash)
    VALUES(actor,request_key,operation_name,request_hash) ON CONFLICT (actor_id,idempotency_key) DO NOTHING;
    IF NOT FOUND THEN
      SELECT * INTO STRICT previous FROM public.financial_idempotency i
      WHERE i.actor_id=actor AND i.idempotency_key=request_key;
      IF previous.operation<>operation_name OR previous.request_hash<>request_hash OR previous.response_body IS NULL THEN
        RAISE EXCEPTION 'Idempotency key already used for another request' USING ERRCODE='23505';
      END IF;
      RETURN QUERY SELECT previous.response_body,true;
      RETURN;
    END IF;
  END IF;
  SELECT * INTO STRICT config FROM public.financial_settings s WHERE s.id=1;
  IF payload->>'amount' IS NULL OR payload->>'amount' !~ '^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'Invalid exact amount' USING ERRCODE='22023';
  END IF;
  amount_value := (payload->>'amount')::numeric;
  IF amount_value<=0 OR amount_value>
      (CASE WHEN kind='collections' THEN config.collection_limit ELSE config.donation_limit END) THEN
    RAISE EXCEPTION 'Amount exceeds the configured limits' USING ERRCODE='22023';
  END IF;
  IF payload->>'currency' IS DISTINCT FROM config.currency::text THEN
    RAISE EXCEPTION 'Invalid financial currency' USING ERRCODE='22023';
  END IF;
  IF payment_method IS NULL OR payment_method NOT IN ('CASH','BANK_TRANSFER','CHEQUE','UPI_RECORDED')
     OR NOT EXISTS(SELECT FROM public.financial_payment_methods p WHERE p.code=payment_method AND p.manual_only AND p.active)
     OR (payment_method<>'CASH' AND payment_reference IS NULL)
     OR (payment_reference IS NOT NULL AND (length(payment_reference)>120 OR upper(payment_reference) !~ '^[A-Z0-9][A-Z0-9 ._/-]*$')) THEN
    RAISE EXCEPTION 'Invalid manual payment method or reference' USING ERRCODE='22023';
  END IF;
  IF kind='collections' THEN
    IF payer IS NULL OR payer=actor OR payer=collector OR nullif(btrim(payload->>'category'),'') IS NULL
       OR length(payload->>'description')>2000 THEN
      RAISE EXCEPTION 'Invalid collection payer or details' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.financial_collections(reference,collector_id,payer_id,amount,currency,category,
      payment_method,payment_reference,collected_at,description,created_by)
    VALUES('COL-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
      collector,payer,amount_value,config.currency,payload->>'category',payment_method,payment_reference,
      coalesce((payload->>'collected_at')::timestamptz,statement_timestamp()),payload->>'description',actor)
    RETURNING id,reference,status,amount,currency,created_at INTO created;
  ELSE
    IF (payload->>'donor_user_id' IS NULL AND nullif(btrim(payload->>'donor_name'),'') IS NULL)
       OR nullif(btrim(payload->>'purpose'),'') IS NULL OR length(payload->>'notes')>2000 THEN
      RAISE EXCEPTION 'Invalid donation donor or details' USING ERRCODE='22023';
    END IF;
    IF campaign IS NOT NULL AND NOT EXISTS (
      SELECT FROM public.donation_campaigns c WHERE c.id=campaign AND c.status='ACTIVE'
      AND c.starts_at<=statement_timestamp() AND c.ends_at>statement_timestamp() AND c.fund_classification IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Donation campaign is not active and classified' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.financial_donations(reference,donor_user_id,donor_name,amount,currency,purpose,
      campaign_id,payment_method,payment_reference,donated_at,notes,created_by)
    VALUES('DON-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,20)),
      (payload->>'donor_user_id')::uuid,payload->>'donor_name',amount_value,config.currency,payload->>'purpose',
      campaign,payment_method,payment_reference,
      coalesce((payload->>'donated_at')::timestamptz,statement_timestamp()),payload->>'notes',actor)
    RETURNING id,reference,status,amount,currency,created_at INTO created;
  END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,upper(kind) || '_CREATED',kind,created.id::text,'{}');
  body := to_jsonb(created) || jsonb_build_object('amount',created.amount::text);
  IF request_key IS NOT NULL THEN
    UPDATE public.financial_idempotency i SET response_status=201,response_body=body
    WHERE i.actor_id=actor AND i.idempotency_key=request_key;
  END IF;
  replay := false;
  RETURN NEXT;
END
$_$;


ALTER FUNCTION ghhf_finance.submit_record(actor uuid, session_id uuid, kind text, payload jsonb, request_key text, request_hash text) OWNER TO ghhf_finance_owner;

--
-- Name: update_settings(uuid, uuid, text, numeric, numeric, text, boolean); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.update_settings(actor uuid, session_id uuid, new_currency text, collection_cap numeric, donation_cap numeric, new_prefix text, disable_internal boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
BEGIN
  IF NOT EXISTS (SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN') THEN
    RAISE EXCEPTION 'An active ADMIN session is required' USING ERRCODE='42501';
  END IF;
  IF (new_currency IS NOT NULL AND new_currency !~ '^[A-Z]{3}$')
     OR (new_prefix IS NOT NULL AND new_prefix !~ '^[A-Z0-9-]{1,20}$')
     OR (collection_cap IS NOT NULL AND (collection_cap<=0 OR collection_cap>=1e12 OR scale(collection_cap)>2))
     OR (donation_cap IS NOT NULL AND (donation_cap<=0 OR donation_cap>=1e12 OR scale(donation_cap)>2))
     OR disable_internal IS NULL THEN
    RAISE EXCEPTION 'Invalid financial settings' USING ERRCODE='22023';
  END IF;
  IF num_nonnulls(new_currency,collection_cap,donation_cap,new_prefix)=0 AND NOT disable_internal THEN RETURN; END IF;
  UPDATE public.financial_settings s SET
    currency=coalesce(new_currency,s.currency),
    collection_limit=coalesce(collection_cap,s.collection_limit),
    donation_limit=coalesce(donation_cap,s.donation_limit),
    receipt_prefix=coalesce(new_prefix,s.receipt_prefix),
    internal_finance_enabled=CASE WHEN disable_internal THEN false ELSE s.internal_finance_enabled END,
    live_finance_enabled=CASE WHEN disable_internal THEN false ELSE s.live_finance_enabled END,
    updated_by=actor,updated_at=statement_timestamp()
  WHERE s.id=1;
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
  VALUES(actor,'FINANCIAL_SETTINGS_UPDATED','financial_settings','1',
    jsonb_strip_nulls(jsonb_build_object('currency',new_currency,'collection_limit',collection_cap,
      'donation_limit',donation_cap,'receipt_prefix',new_prefix,'internal_finance_disabled',nullif(disable_internal,false))));
END
$_$;


ALTER FUNCTION ghhf_finance.update_settings(actor uuid, session_id uuid, new_currency text, collection_cap numeric, donation_cap numeric, new_prefix text, disable_internal boolean) OWNER TO ghhf_finance_owner;

--
-- Name: verify_collection(uuid, uuid, uuid, boolean, boolean); Type: FUNCTION; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_finance.verify_collection(actor uuid, sid uuid, cid uuid, cleared boolean, attested boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE c record;
BEGIN
 IF EXISTS(SELECT FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code='ADMIN') THEN
   SELECT id,payer_id,collector_id INTO c FROM public.financial_collections
   WHERE id=cid AND status='PENDING' AND created_by<>actor AND collector_id IS DISTINCT FROM actor FOR UPDATE;
   IF FOUND THEN
     IF attested IS TRUE THEN
       INSERT INTO public.collection_payer_photos(collection_id,payer_id,mime_type,file_data,sha256,verified_by)
       SELECT cid,c.payer_id,i.mime_type,i.file_data,i.sha256,actor
       FROM public.agent_collection_photo_intake i WHERE i.collection_id=cid AND i.uploaded_by=c.collector_id
       ON CONFLICT(collection_id) DO NOTHING;
     END IF;
     INSERT INTO public.collection_payer_photos(collection_id,payer_id,source_kyc_id,mime_type,file_data,sha256,verified_by)
     SELECT cid,c.payer_id,k.id,k.mime_type,k.file_data,k.sha256,actor
     FROM public.member_kyc_documents k WHERE k.user_id=c.payer_id AND k.document_type='PHOTOGRAPH'
       AND k.status='APPROVED' AND public.is_collection_image(k.mime_type,k.file_data)
     ORDER BY k.reviewed_at DESC NULLS LAST,k.created_at DESC LIMIT 1
     ON CONFLICT(collection_id) DO NOTHING;
   END IF;
 END IF;
 RETURN ghhf_finance.review_record(actor,sid,'collections',cid,'verify',NULL,cleared);
END
$$;


ALTER FUNCTION ghhf_finance.verify_collection(actor uuid, sid uuid, cid uuid, cleared boolean, attested boolean) OWNER TO ghhf_finance_owner;

--
-- Name: dashboard_inbox(uuid, uuid, boolean); Type: FUNCTION; Schema: ghhf_notification; Owner: ghhf_notification_owner
--

CREATE FUNCTION ghhf_notification.dashboard_inbox(actor_arg uuid, session_arg uuid, include_arg boolean) RETURNS TABLE(id text, campaign_id uuid, title text, message text, created_at timestamp with time zone, read_at timestamp with time zone, category text, destination text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$

WITH viewer AS (
  SELECT a.id,a.role_code,(a.role_code='ADMIN' AND include_arg IS TRUE) AS show_fixtures FROM ghhf_auth.session_actor(actor_arg,session_arg) a
), candidates AS (
  SELECT 'campaign:'||n.id AS id,n.campaign_id,n.title,n.message,n.created_at,n.read_at,
         'campaign' AS category,NULL::text AS destination
  FROM in_app_notifications n JOIN viewer v ON n.user_id=v.id
  JOIN donation_campaigns c ON c.id=n.campaign_id JOIN users maker ON maker.id=c.created_by
  WHERE public.qa_fixture_visible('campaign',c.id,v.show_fixtures) AND public.qa_fixture_visible('notification',n.id,v.show_fixtures)
    AND v.role_code=ANY(c.audience_roles)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,'Event cancelled','An event linked to your booking was cancelled. Your booking history has been retained.',
    h.created_at,NULL,'event',CASE WHEN v.role_code='ADMIN' THEN '/admin/seat-booked' END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id
  JOIN users maker ON maker.id=r.created_by CROSS JOIN viewer v
  WHERE h.module_key='events' AND h.action='CANCEL'
    AND EXISTS(SELECT 1 FROM workspace_records b WHERE b.module_key='event-bookings'
        AND b.owner=v.id AND b.payload->>'eventId'=r.id::text AND b.status IN ('SUBMITTED','APPROVED','BOOKED'))
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
     CASE a.action WHEN 'MASTER17_SUBMIT' THEN 'Donation request submitted'
       WHEN 'MASTER17_APPROVE' THEN 'Donation request approved' ELSE 'Donation request rejected' END,
     'A donation request has been updated.',a.created_at,NULL,'donation',
     CASE WHEN v.role_code='ADMIN' THEN '/admin/pending-donation-requests' END
  FROM audit_logs a JOIN donation_requests r ON r.id::text=a.entity_id
  JOIN users maker ON maker.id=r.requester_id CROSS JOIN viewer v
  WHERE a.entity_type='DONATION_REQUEST'
    AND public.qa_fixture_visible('request',r.id,v.show_fixtures)
    AND ((a.action='MASTER17_SUBMIT' AND v.role_code='ADMIN') OR
         (a.action IN ('MASTER17_APPROVE','MASTER17_REJECT') AND r.requester_id=v.id))
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'COLLECTIONS_CREATED' THEN 'Collection submitted'
      WHEN 'COLLECTIONS_VERIFY' THEN 'Collection verified' ELSE 'Collection approved' END,
    'A collection associated with your account has been updated.',a.created_at,NULL,'finance',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/all-collections' END
  FROM audit_logs a JOIN financial_collections c ON c.id::text=a.entity_id
  JOIN viewer v ON c.payer_id=v.id JOIN users maker ON maker.id=c.created_by
  WHERE a.entity_type='collections' AND a.action IN ('COLLECTIONS_CREATED','COLLECTIONS_VERIFY','COLLECTIONS_APPROVE')
    AND public.qa_fixture_visible('collection',c.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'Deposit reconciled','An agent deposit was reconciled.',
         a.created_at,NULL,'finance',CASE WHEN v.role_code='ADMIN' THEN '/admin/agent-fund' END
  FROM audit_logs a JOIN agent_deposits d ON d.id::text=a.entity_id
  JOIN viewer v ON v.id=d.agent_id
  WHERE a.action='AGENT_DEPOSIT_RECONCILED' AND public.qa_fixture_visible('deposit',d.id,v.show_fixtures)
    AND public.qa_fixture_visible('user',d.agent_id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE WHEN a.action='MEMBER_REGISTERED' THEN 'Member registration recorded'
         WHEN a.action IN ('KYC_APPROVED','KYC_APPROVE') THEN 'KYC approved'
         WHEN a.action IN ('KYC_REJECTED','KYC_REJECT') THEN 'KYC rejected' ELSE 'Account permissions updated' END,
    'An authorized account update has been recorded.',a.created_at,NULL,'account',
    CASE WHEN v.role_code='ADMIN' THEN '/admin/permission-history' END
  FROM audit_logs a CROSS JOIN viewer v
  LEFT JOIN member_kyc_documents k ON a.entity_type='KYC' AND k.id::text=a.entity_id
  WHERE ((a.entity_id=v.id::text AND a.action IN ('MEMBER_REGISTERED','PERMISSION_GRANT','PERMISSION_REVOKE',
       'FINANCIAL_PERMISSION_GRANTED','FINANCIAL_PERMISSION_REVOKED')) OR
       (k.user_id=v.id AND a.action IN ('KYC_APPROVED','KYC_REJECTED','KYC_APPROVE','KYC_REJECT')))
    AND public.qa_fixture_visible('user',v.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'HIS claim updated','A claim was submitted or reviewed.',
         a.created_at,NULL,'claims',CASE WHEN v.role_code='ADMIN' THEN '/admin/his-claim' END
  FROM audit_logs a JOIN his_benefit_claims h ON h.id::text=a.entity_id
  JOIN viewer v ON h.claimant_id=v.id JOIN users u ON u.id=v.id
  WHERE a.entity_type='HIS_CLAIM' AND a.action IN ('MASTER17_SUBMIT','MASTER17_APPROVED','MASTER17_REJECTED')
    AND public.qa_fixture_visible('user',u.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,'Yojana application updated','Your application status changed.',
         a.created_at,NULL,'claims',CASE WHEN v.role_code='ADMIN' THEN '/admin/yojana-donation' END
  FROM audit_logs a JOIN viewer v ON a.metadata->>'user_id'=v.id::text JOIN users u ON u.id=v.id
  WHERE a.entity_type='YOJANA_BENEFICIARY' AND a.action IN ('MASTER17_REGISTER','MASTER17_ELIGIBLE','MASTER17_INELIGIBLE','MASTER17_APPROVED','MASTER17_REJECTED')
    AND public.qa_fixture_visible('user',u.id,v.show_fixtures)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,
    CASE r.module_key WHEN 'withdrawals' THEN CASE r.payload->>'requestType'
      WHEN 'AGENT' THEN 'Agent withdrawal request updated' WHEN 'CUSTOMER' THEN 'Customer withdrawal request updated'
      ELSE 'Withdrawal request updated' END
      WHEN 'claims' THEN 'Claim updated' WHEN 'event-bookings' THEN 'Event booking updated'
      ELSE 'Complaint updated' END,
    'A workspace request was submitted or reviewed.',h.created_at,NULL,'workspace',
    CASE WHEN v.role_code='ADMIN' THEN CASE r.module_key
      WHEN 'withdrawals' THEN CASE r.payload->>'requestType' WHEN 'AGENT' THEN '/admin/agent-withdrawal'
        WHEN 'CUSTOMER' THEN '/admin/customer-withdrawal' END
      WHEN 'claims' THEN '/admin/death-claim'
      WHEN 'complaints' THEN '/admin/complaints-solutions' WHEN 'event-bookings' THEN '/admin/seat-booked' END END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id AND r.module_key=h.module_key
  JOIN viewer v ON r.owner=v.id JOIN users u ON u.id=r.owner
  WHERE r.module_key IN ('withdrawals','claims','event-bookings','complaints')
    AND (r.module_key<>'claims' OR upper(COALESCE(r.payload->>'claimType',r.payload->>'claim_type',''))='DEATH')
    AND h.action IN ('SUBMIT','APPROVE','REJECT','RESOLVE','CREATE')
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures) AND public.qa_fixture_visible('withdrawal',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,c.id,'Donation campaign active','An approved campaign is now open.',
    a.created_at,NULL,'campaign',NULL
  FROM audit_logs a JOIN donation_campaigns c ON c.id::text=a.entity_id
  JOIN users maker ON maker.id=c.created_by CROSS JOIN viewer v
  WHERE a.entity_type='DONATION_CAMPAIGN' AND a.action='MASTER17_ACTIVATE'
    AND c.status='ACTIVE' AND c.starts_at<=now() AND c.ends_at>now() AND v.role_code=ANY(c.audience_roles)
    AND public.qa_fixture_visible('campaign',c.id,v.show_fixtures)
  UNION ALL
  SELECT 'workspace:'||h.id,NULL,'Event announced','A published event is available in the event workspace.',
    h.created_at,NULL,'event',CASE WHEN v.role_code='ADMIN' THEN '/admin/upcoming-events' END
  FROM workspace_history h JOIN workspace_records r ON r.id=h.record_id AND r.module_key=h.module_key
  JOIN users maker ON maker.id=r.created_by CROSS JOIN viewer v
  WHERE r.module_key='events' AND r.status='PUBLISHED' AND h.action='PUBLISH'
    AND (v.role_code='ADMIN' OR (v.role_code IN ('SUB_ADMIN','EMPLOYEE') AND EXISTS (SELECT 1 FROM user_permissions p WHERE p.user_id=v.id AND p.permission_code='workspace.events.read')))
    AND public.qa_fixture_visible('workspace',r.id,v.show_fixtures)
  UNION ALL
  SELECT 'audit:'||a.id,NULL,
    CASE a.action WHEN 'DATABASE_BACKUP_CREATED' THEN 'Database backup recorded' ELSE 'Financial settings updated' END,
    'An authorized administrative update was recorded.',a.created_at,NULL,'system',
    CASE a.action WHEN 'DATABASE_BACKUP_CREATED' THEN '/admin/backup-data' ELSE '/admin/financial-settings' END
  FROM audit_logs a JOIN users maker ON maker.id=a.actor_id CROSS JOIN viewer v
  WHERE v.role_code='ADMIN' AND a.action IN ('DATABASE_BACKUP_CREATED','FINANCIAL_SETTINGS_UPDATED')
    AND public.qa_fixture_visible('user',maker.id,v.show_fixtures)
), inbox AS (
  SELECT c.id,c.campaign_id,c.title,c.message,c.created_at,c.category,c.destination,
     COALESCE(c.read_at,state.read_at) AS read_at
  FROM candidates c
  LEFT JOIN LATERAL (
     SELECT min(created_at) FILTER(WHERE action='NOTIFICATION_CENTER_READ') AS read_at,
            bool_or(action='NOTIFICATION_CENTER_CLEAR') AS hidden
     FROM audit_logs WHERE actor_id=actor_arg AND entity_type='notification_center' AND entity_id=c.id
       AND action IN ('NOTIFICATION_CENTER_READ','NOTIFICATION_CENTER_CLEAR')
  ) state ON TRUE
  WHERE NOT COALESCE(state.hidden,false)
)
SELECT inbox.id,inbox.campaign_id,inbox.title,inbox.message,inbox.created_at,inbox.read_at,
       inbox.category,inbox.destination FROM inbox
$$;


ALTER FUNCTION ghhf_notification.dashboard_inbox(actor_arg uuid, session_arg uuid, include_arg boolean) OWNER TO ghhf_notification_owner;

--
-- Name: inbox(uuid, uuid, boolean); Type: FUNCTION; Schema: ghhf_notification; Owner: ghhf_owner
--

CREATE FUNCTION ghhf_notification.inbox(uuid, uuid, boolean) RETURNS SETOF record
    LANGUAGE sql STABLE
    AS $$
SELECT NULL::uuid AS id, NULL::uuid AS user_id, NULL::text AS title, NULL::text AS body, NULL::boolean AS read, NULL::timestamptz AS created_at WHERE false;
$$;


ALTER FUNCTION ghhf_notification.inbox(uuid, uuid, boolean) OWNER TO ghhf_owner;

--
-- Name: mark(uuid, uuid, boolean, text, text[]); Type: FUNCTION; Schema: ghhf_notification; Owner: ghhf_owner
--

CREATE FUNCTION ghhf_notification.mark(uuid, uuid, boolean, text, text[]) RETURNS void
    LANGUAGE sql STABLE
    AS $$
SELECT 1 WHERE false;
$$;


ALTER FUNCTION ghhf_notification.mark(uuid, uuid, boolean, text, text[]) OWNER TO ghhf_owner;

--
-- Name: bank_payload(jsonb); Type: FUNCTION; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_withdraw.bank_payload(p jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$ SELECT jsonb_build_object('bank_name',p->>'bank_name','bank_branch',p->>'bank_branch','account_holder_name',p->>'account_holder_name','account_number',p->>'account_number','ifsc_code',p->>'ifsc_code') $$;


ALTER FUNCTION ghhf_withdraw.bank_payload(p jsonb) OWNER TO ghhf_finance_owner;

--
-- Name: enforce_owner_role(); Type: FUNCTION; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_withdraw.enforce_owner_role() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE owner_role text;
BEGIN
 SELECT role_code INTO owner_role FROM users WHERE id=NEW.sub_agent_id;
 IF owner_role='AGENT' THEN
 IF NEW.parent_agent_id IS NOT NULL THEN RAISE EXCEPTION 'Agent own withdrawal must not have a parent' USING ERRCODE='23514'; END IF;
 ELSIF owner_role='SUB_AGENT' THEN
 IF NEW.parent_agent_id IS NULL OR NEW.parent_agent_id=NEW.sub_agent_id OR NOT EXISTS(select from users where id=NEW.parent_agent_id and role_code='AGENT') THEN RAISE EXCEPTION 'Sub-Agent request requires its eligible Parent Agent' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(select from agent_profiles where user_id=NEW.sub_agent_id AND parent_agent_id=NEW.parent_agent_id) THEN RAISE EXCEPTION 'Sub-Agent parent ownership mismatch' USING ERRCODE='23514'; END IF;
 ELSE RAISE EXCEPTION 'Withdrawal owner must be Agent or Sub-Agent' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.sub_agent_id IS DISTINCT FROM OLD.sub_agent_id OR NEW.parent_agent_id IS DISTINCT FROM OLD.parent_agent_id OR NEW.requested_amount IS DISTINCT FROM OLD.requested_amount OR NEW.currency IS DISTINCT FROM OLD.currency) THEN RAISE EXCEPTION 'Withdrawal ownership, amount and parent are immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


ALTER FUNCTION ghhf_withdraw.enforce_owner_role() OWNER TO ghhf_finance_owner;

--
-- Name: process(uuid, uuid, text, uuid, jsonb); Type: FUNCTION; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_withdraw.process(actor uuid, sid uuid, operation text, target uuid, p jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
DECLARE role text; owner_role text; w public.withdrawal_requests; old ghhf_withdraw.requests; balance numeric;
 amount numeric; parent uuid; status_to text; debit uuid; credit uuid; jid uuid;
BEGIN
 SELECT u.role_code INTO role FROM users u JOIN sessions s ON s.user_id=u.id
 WHERE u.id=actor AND u.active AND NOT u.is_deceased AND s.id=sid AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp();
 IF role IS NULL OR NOT EXISTS(select from financial_settings where id=1 and internal_finance_enabled) THEN RAISE insufficient_privilege; END IF;
 IF operation='submit' THEN
 IF role NOT IN ('AGENT','SUB_AGENT') OR target IS NULL THEN RAISE insufficient_privilege; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text||target::text,122));
 SELECT * INTO old FROM ghhf_withdraw.requests WHERE requests.actor=process.actor AND key=target;
 IF FOUND THEN
 IF old.payload<>p THEN RAISE EXCEPTION 'Idempotency key reused with different details' USING ERRCODE='P1221'; END IF;
 RETURN (select to_jsonb(r)||'{"replay":true}'::jsonb from withdrawal_requests r where id=old.request);
 END IF;
 IF p->>'requested_amount' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Invalid amount' USING ERRCODE='P1221'; END IF;
 amount:=(p->>'requested_amount')::numeric;
 IF amount<=0 OR nullif(trim(p->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'Positive amount and reason required' USING ERRCODE='P1221'; END IF;
 IF role='AGENT' THEN PERFORM ghhf_withdraw.validate_unverified_bank(p);
 ELSE
 IF nullif(trim(p->>'bank_name'),'') IS NULL OR nullif(trim(p->>'account_holder_name'),'') IS NULL
 OR coalesce(p->>'account_number','') !~ '^[0-9]{6,30}$' OR coalesce(p->>'ifsc_code','') !~ '^[A-Z]{4}0[A-Z0-9]{6}$'
 THEN RAISE EXCEPTION 'Valid bank details required' USING ERRCODE='P1221'; END IF;
 END IF;
 SELECT available_balance INTO balance FROM incentive_wallets WHERE user_id=actor FOR UPDATE;
 IF balance IS NULL OR balance<amount THEN RAISE EXCEPTION 'Insufficient available balance' USING ERRCODE='P1221'; END IF;
 IF role='SUB_AGENT' THEN
 SELECT parent_agent_id INTO parent FROM agent_profiles a JOIN users u ON u.id=a.parent_agent_id AND u.active AND u.role_code='AGENT' WHERE a.user_id=actor;
 IF parent IS NULL OR (select count(distinct document_type) from withdrawal_documents where uploaded_by=actor AND id IN
 ((p->>'pan_card_document_id')::uuid,(p->>'aadhaar_card_document_id')::uuid,(p->>'bank_account_document_id')::uuid))<>3
 THEN RAISE EXCEPTION 'Eligible parent and three owned documents required' USING ERRCODE='P1221'; END IF;
 END IF;
 INSERT INTO ghhf_withdraw.requests VALUES(actor,target,p,NULL);
 INSERT INTO withdrawal_requests(sub_agent_id,parent_agent_id,requested_amount,currency,reason,status,
 bank_name,bank_branch,account_holder_name,account_number,ifsc_code,pan_card_document_id,aadhaar_card_document_id,bank_account_document_id)
 VALUES(actor,parent,amount,'INR',p->>'reason','SUBMITTED',p->>'bank_name',p->>'bank_branch',p->>'account_holder_name',p->>'account_number',CASE WHEN role='AGENT' THEN NULL ELSE p->>'ifsc_code' END,
 (p->>'pan_card_document_id')::uuid,(p->>'aadhaar_card_document_id')::uuid,(p->>'bank_account_document_id')::uuid) RETURNING * INTO w;
 UPDATE ghhf_withdraw.requests SET request=w.id WHERE requests.actor=process.actor AND key=target;
 IF role='AGENT' THEN
 INSERT INTO ghhf_withdraw.bank_revisions(request,revision,actor,details,action) VALUES(w.id,1,actor,ghhf_withdraw.bank_payload(p),'SUBMITTED');
 UPDATE withdrawal_requests SET bank_warning=(p->>'ifsc_code' !~ '^[A-Z]{4}0[A-Z0-9]{6}$') WHERE id=w.id RETURNING * INTO w;
 END IF;
 RETURN to_jsonb(w);
 END IF;
 SELECT * INTO w FROM withdrawal_requests WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE='P1222'; END IF;
 SELECT role_code INTO owner_role FROM users WHERE id=w.sub_agent_id;
 IF (owner_role='AGENT' AND w.parent_agent_id IS NOT NULL) OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NULL) OR owner_role NOT IN ('AGENT','SUB_AGENT') THEN RAISE EXCEPTION 'Withdrawal owner role requires reconciliation' USING ERRCODE='P1241'; END IF;
 IF operation='bank-details' THEN
 IF NOT(role='ADMIN' OR actor=w.sub_agent_id) THEN RAISE insufficient_privilege; END IF;
 RETURN to_jsonb(w)||jsonb_build_object('review_context',jsonb_build_object('owner_role',owner_role,'direct_admin_review',owner_role='AGENT' AND w.parent_agent_id IS NULL,'can_review',role='ADMIN' AND actor<>w.sub_agent_id AND ((owner_role='AGENT' AND w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NOT NULL AND w.status='ADMIN_REVIEW' AND w.parent_agent_reviewed_by=w.parent_agent_id)),'can_approve',role='ADMIN' AND actor<>w.sub_agent_id AND NOT w.correction_required AND ((owner_role='AGENT' AND w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NOT NULL AND w.status='ADMIN_REVIEW' AND w.parent_agent_reviewed_by=w.parent_agent_id))))||jsonb_build_object('bank_details',coalesce((select details from ghhf_withdraw.bank_revisions where request=w.id order by revision desc limit 1),ghhf_withdraw.bank_payload(to_jsonb(w))));
 END IF;
 IF operation IN ('return-correction','correct') THEN
 IF w.parent_agent_id IS NOT NULL OR w.status<>'SUBMITTED' THEN RAISE EXCEPTION 'Correction state changed' USING ERRCODE='P1221'; END IF;
 IF operation='return-correction' THEN
 IF role<>'ADMIN' OR actor=w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.correction_required OR nullif(trim(p->>'reason'),'') IS NULL OR length(p->>'reason')>1000 THEN RAISE EXCEPTION 'Correction reason required or already returned' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET correction_required=true,correction_reason=p->>'reason' WHERE id=w.id RETURNING * INTO w;
 INSERT INTO ghhf_withdraw.audit(request,actor,action,metadata) VALUES(w.id,actor,'RETURN_CORRECTION:'||(select coalesce(max(revision),0) from ghhf_withdraw.bank_revisions where request=w.id),jsonb_build_object('reason',p->>'reason'));
 ELSE
 IF role<>'AGENT' OR actor<>w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF NOT w.correction_required THEN
 IF (select details from ghhf_withdraw.bank_revisions where request=w.id order by revision desc limit 1)=ghhf_withdraw.bank_payload(p) THEN RETURN to_jsonb(w)||'{"replay":true}'::jsonb; END IF;
 RAISE EXCEPTION 'Request was not returned for correction' USING ERRCODE='P1221'; END IF;
 PERFORM ghhf_withdraw.validate_unverified_bank(p);
 INSERT INTO ghhf_withdraw.bank_revisions(request,revision,actor,details,action) SELECT w.id,coalesce(max(revision),0)+1,process.actor,ghhf_withdraw.bank_payload(p),'CORRECTED' FROM ghhf_withdraw.bank_revisions WHERE request=w.id;
 UPDATE withdrawal_requests SET bank_name=p->>'bank_name',bank_branch=p->>'bank_branch',account_holder_name=p->>'account_holder_name',account_number=p->>'account_number',ifsc_code=NULL,bank_warning=(p->>'ifsc_code' !~ '^[A-Z]{4}0[A-Z0-9]{6}$'),correction_required=false,correction_reason=NULL WHERE id=w.id RETURNING * INTO w;
 INSERT INTO ghhf_withdraw.audit(request,actor,action,metadata) VALUES(w.id,actor,'CORRECTED:'||(select max(revision) from ghhf_withdraw.bank_revisions where request=w.id),jsonb_build_object('reservation_preserved',true));
 END IF;
 RETURN to_jsonb(w);
 END IF;
 IF operation='admin-review' AND p->>'action'='approve' AND w.correction_required THEN RAISE EXCEPTION 'Bank details await correction' USING ERRCODE='P1221'; END IF;
 IF operation='parent-review' THEN
 IF role<>'AGENT' OR actor IS DISTINCT FROM w.parent_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.status NOT IN ('SUBMITTED','PARENT_REVIEW') THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
 IF p->>'action'<>'forward_to_admin' THEN RAISE EXCEPTION 'Unsupported parent action' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status='ADMIN_REVIEW',parent_agent_reviewed_by=actor,parent_agent_reviewed_at=clock_timestamp(),parent_agent_review_reason=p->>'reason' WHERE id=target RETURNING * INTO w;
 ELSIF operation='parent-final-approval' THEN
 IF role<>'AGENT' OR actor IS DISTINCT FROM w.parent_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.status<>'ADMIN_APPROVED' THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
 status_to:=CASE p->>'action' WHEN 'approve' THEN 'APPROVED_FOR_PAYMENT' WHEN 'reject' THEN 'PARENT_FINAL_REJECTED' END;
 IF status_to IS NULL THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status=status_to,parent_final_approved_by=actor,parent_final_approved_at=clock_timestamp(),parent_final_reason=p->>'reason' WHERE id=target RETURNING * INTO w;
 ELSIF operation='admin-review' THEN
 IF role<>'ADMIN' OR actor=w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF NOT ((owner_role='AGENT' AND w.parent_agent_id IS NULL AND w.status='SUBMITTED') OR (owner_role='SUB_AGENT' AND w.parent_agent_id IS NOT NULL AND w.status='ADMIN_REVIEW' AND w.parent_agent_reviewed_by=w.parent_agent_id)) THEN RAISE EXCEPTION 'Review state changed' USING ERRCODE='P1221'; END IF;
 status_to:=CASE p->>'action' WHEN 'approve' THEN 'ADMIN_APPROVED' WHEN 'reject' THEN 'ADMIN_REJECTED' END;
 IF status_to IS NULL OR (status_to='ADMIN_REJECTED' AND nullif(trim(p->>'reason'),'') IS NULL) THEN RAISE EXCEPTION 'Invalid action or missing rejection reason' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status=status_to,admin_reviewed_by=actor,admin_reviewed_at=clock_timestamp(),admin_review_reason=p->>'reason' WHERE id=target RETURNING * INTO w;
 ELSIF operation='pay' THEN
 IF role<>'ADMIN' OR actor=w.sub_agent_id THEN RAISE insufficient_privilege; END IF;
 IF w.status='PAID' THEN
 IF w.payment_reference=p->>'payment_reference' AND w.payment_method=p->>'payment_method' AND w.payment_evidence=p->>'payment_evidence'
 THEN RETURN to_jsonb(w)||'{"replay":true}'::jsonb; END IF;
 RAISE EXCEPTION 'Payment already recorded with different details' USING ERRCODE='P1221'; END IF;
 IF NOT ((w.parent_agent_id IS NULL AND w.status='ADMIN_APPROVED') OR (w.parent_agent_id IS NOT NULL AND w.status='APPROVED_FOR_PAYMENT')) THEN RAISE EXCEPTION 'Payment not approved' USING ERRCODE='P1221'; END IF;
 IF p->>'payment_method' IS DISTINCT FROM 'BANK_TRANSFER' OR nullif(trim(p->>'payment_reference'),'') IS NULL OR nullif(trim(p->>'payment_evidence'),'') IS NULL THEN RAISE EXCEPTION 'Manual payment evidence required' USING ERRCODE='P1221'; END IF;
 SELECT a.payable,a.bank INTO debit,credit FROM ghhf_withdraw.accounts a JOIN financial_accounts d ON d.id=a.payable AND d.active AND d.account_type='LIABILITY' JOIN financial_accounts c ON c.id=a.bank AND c.active AND c.account_type='BANK';
 IF debit IS NULL THEN RAISE EXCEPTION 'Approved withdrawal accounting mapping required' USING ERRCODE='P1221'; END IF;
 UPDATE withdrawal_requests SET status='PAID',paid_by=actor,paid_at=clock_timestamp(),payment_method=p->>'payment_method',payment_reference=p->>'payment_reference',payment_evidence=p->>'payment_evidence' WHERE id=target RETURNING * INTO w;
 INSERT INTO ghhf_withdraw.journals(withdrawal,amount,debit_account,credit_account,actor,evidence,reference) VALUES(w.id,w.requested_amount,debit,credit,actor,w.payment_evidence,w.payment_reference) RETURNING id INTO jid;
 INSERT INTO ghhf_withdraw.journal_lines VALUES(jid,'DEBIT',debit,w.requested_amount),(jid,'CREDIT',credit,w.requested_amount);
 IF (select sum(case l.side when 'DEBIT' then l.amount else -l.amount end) from ghhf_withdraw.journal_lines l where l.journal=jid)<>0 THEN RAISE EXCEPTION 'Unbalanced withdrawal journal'; END IF;
 INSERT INTO ghhf_withdraw.audit(request,actor,action,metadata) VALUES(w.id,actor,'PAID',jsonb_build_object('journal',jid,'amount',w.requested_amount,'reference',w.payment_reference));
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='P1221'; END IF;
 RETURN to_jsonb(w);
END $_$;


ALTER FUNCTION ghhf_withdraw.process(actor uuid, sid uuid, operation text, target uuid, p jsonb) OWNER TO ghhf_finance_owner;

--
-- Name: validate_unverified_bank(jsonb); Type: FUNCTION; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE FUNCTION ghhf_withdraw.validate_unverified_bank(p jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $_$
BEGIN
 IF NOT (p ?& ARRAY['bank_name','account_holder_name','account_number','ifsc_code']) OR
 EXISTS(select from jsonb_each_text(ghhf_withdraw.bank_payload(p)) v WHERE v.value ~ '[[:cntrl:]]' OR length(v.value)>CASE v.key WHEN 'bank_name' THEN 100 WHEN 'bank_branch' THEN 100 WHEN 'account_holder_name' THEN 150 WHEN 'account_number' THEN 30 ELSE 128 END) OR
 EXISTS(select from unnest(ARRAY['bank_name','account_holder_name','account_number','ifsc_code']) k WHERE nullif(trim(p->>k),'') IS NULL) OR coalesce(p->>'account_number','') !~ '^[0-9]{6,30}$'
 THEN RAISE EXCEPTION 'Required bank details exceed safe input limits or are missing' USING ERRCODE='P1221'; END IF;
END $_$;


ALTER FUNCTION ghhf_withdraw.validate_unverified_bank(p jsonb) OWNER TO ghhf_finance_owner;

--
-- Name: admin_backup_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.admin_backup_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    file_name text NOT NULL,
    storage_path text NOT NULL,
    sha256 text NOT NULL,
    size_bytes bigint NOT NULL,
    status text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_backup_records_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT admin_backup_records_size_bytes_check CHECK ((size_bytes > 0)),
    CONSTRAINT admin_backup_records_status_check CHECK ((status = ANY (ARRAY['VERIFIED'::text, 'FAILED'::text])))
);


ALTER TABLE public.admin_backup_records OWNER TO ghhf_owner;

--
-- Name: admin_backup_records(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.admin_backup_records(uuid, uuid) RETURNS SETOF public.admin_backup_records
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.admin_backup_records t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.admin_backup_records(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: agent_appointment_templates(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.agent_appointment_templates(actor uuid, session_id uuid) RETURNS TABLE(id uuid, document_type text, version integer, template_html text, template_css text, placeholders jsonb, is_draft boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.document_type,t.version,t.template_html,t.template_css,t.placeholders,t.is_draft
 FROM public.document_templates t
 WHERE t.document_type='APPOINTMENT_LETTER' AND EXISTS(
 SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code IN ('AGENT','SUB_AGENT')
 AND (t.is_draft OR EXISTS(SELECT FROM public.agent_documents d
 WHERE d.agent_user_id=a.id AND d.template_id=t.id AND d.document_type='APPOINTMENT_LETTER')))
$_$;


ALTER FUNCTION ghhf_workspace.agent_appointment_templates(actor uuid, session_id uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: agent_donation_file_count(uuid, uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.agent_donation_file_count(actor uuid, session_id uuid, request_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT count(*)::integer FROM public.donation_request_files f
 JOIN public.donation_requests r ON r.id=f.request_id
 JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code IN ('AGENT','SUB_AGENT','EMPLOYEE','SUB_ADMIN','MEMBER')
 AND r.requester_id=a.id AND r.id=$3
$_$;


ALTER FUNCTION ghhf_workspace.agent_donation_file_count(actor uuid, session_id uuid, request_id uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: agent_fund_transactions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_fund_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_id uuid NOT NULL,
    direction character varying(8) NOT NULL,
    amount numeric(14,2) NOT NULL,
    currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    transaction_type character varying(40) NOT NULL,
    reference character varying(100),
    description text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reconciliation_id uuid,
    CONSTRAINT agent_fund_transactions_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT agent_fund_transactions_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT agent_fund_transactions_direction_check CHECK (((direction)::text = ANY ((ARRAY['CREDIT'::character varying, 'DEBIT'::character varying])::text[])))
);


ALTER TABLE public.agent_fund_transactions OWNER TO ghhf_owner;

--
-- Name: agent_fund_transactions(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.agent_fund_transactions(uuid, uuid) RETURNS SETOF public.agent_fund_transactions
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.agent_fund_transactions t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.agent_fund_transactions(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: agent_id_card_templates(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.agent_id_card_templates(actor uuid, session_id uuid) RETURNS TABLE(id uuid, document_type text, version integer, template_html text, template_css text, placeholders jsonb, is_draft boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.document_type,t.version,t.template_html,t.template_css,t.placeholders,t.is_draft
 FROM public.document_templates t WHERE t.document_type='ID_CARD' AND EXISTS(
 SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code IN ('AGENT','SUB_AGENT')
 AND (t.is_draft OR EXISTS(SELECT FROM public.agent_documents d
 WHERE d.agent_user_id=a.id AND d.template_id=t.id AND d.document_type='ID_CARD')))
$_$;


ALTER FUNCTION ghhf_workspace.agent_id_card_templates(actor uuid, session_id uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: incentive_rules; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.incentive_rules (
    version integer DEFAULT 1 NOT NULL,
    name text NOT NULL,
    description text,
    rules_json jsonb NOT NULL,
    effective_from date DEFAULT CURRENT_DATE NOT NULL,
    effective_to date,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    activated_by uuid,
    activated_at timestamp with time zone,
    CONSTRAINT incentive_rules_check CHECK (((effective_to IS NULL) OR (effective_to >= effective_from)))
);


ALTER TABLE public.incentive_rules OWNER TO ghhf_owner;

--
-- Name: incentive_wallets; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.incentive_wallets (
    user_id uuid NOT NULL,
    lifetime_earnings numeric(14,2) DEFAULT 0 NOT NULL,
    direct_member_earnings numeric(14,2) DEFAULT 0 NOT NULL,
    network_earnings numeric(14,2) DEFAULT 0 NOT NULL,
    pending_balance numeric(14,2) DEFAULT 0 NOT NULL,
    approved_balance numeric(14,2) DEFAULT 0 NOT NULL,
    available_balance numeric(14,2) DEFAULT 0 NOT NULL,
    reserved_withdrawal_amount numeric(14,2) DEFAULT 0 NOT NULL,
    total_withdrawn numeric(14,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT incentive_wallets_approved_balance_check CHECK ((approved_balance >= (0)::numeric)),
    CONSTRAINT incentive_wallets_available_balance_check CHECK ((available_balance >= (0)::numeric)),
    CONSTRAINT incentive_wallets_check CHECK ((available_balance = (approved_balance - reserved_withdrawal_amount))),
    CONSTRAINT incentive_wallets_direct_member_earnings_check CHECK ((direct_member_earnings >= (0)::numeric)),
    CONSTRAINT incentive_wallets_lifetime_earnings_check CHECK ((lifetime_earnings >= (0)::numeric)),
    CONSTRAINT incentive_wallets_network_earnings_check CHECK ((network_earnings >= (0)::numeric)),
    CONSTRAINT incentive_wallets_pending_balance_check CHECK ((pending_balance >= (0)::numeric)),
    CONSTRAINT incentive_wallets_reserved_withdrawal_amount_check CHECK ((reserved_withdrawal_amount >= (0)::numeric)),
    CONSTRAINT incentive_wallets_total_withdrawn_check CHECK ((total_withdrawn >= (0)::numeric))
);


ALTER TABLE public.incentive_wallets OWNER TO ghhf_owner;

--
-- Name: withdrawal_requests; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.withdrawal_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sub_agent_id uuid NOT NULL,
    parent_agent_id uuid,
    requested_amount numeric(14,2) NOT NULL,
    currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'SUBMITTED'::text NOT NULL,
    pan_card_document_id uuid,
    aadhaar_card_document_id uuid,
    bank_account_document_id uuid,
    bank_name text,
    bank_branch text,
    account_holder_name text,
    account_number text,
    ifsc_code text,
    parent_agent_reviewed_by uuid,
    parent_agent_reviewed_at timestamp with time zone,
    parent_agent_review_reason text,
    admin_reviewed_by uuid,
    admin_reviewed_at timestamp with time zone,
    admin_review_reason text,
    parent_final_approved_by uuid,
    parent_final_approved_at timestamp with time zone,
    parent_final_reason text,
    paid_by uuid,
    paid_at timestamp with time zone,
    payment_reference text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_method text,
    payment_evidence text,
    bank_warning boolean DEFAULT false NOT NULL,
    correction_required boolean DEFAULT false NOT NULL,
    correction_reason text,
    CONSTRAINT withdrawal_requests_check CHECK ((parent_agent_id IS DISTINCT FROM sub_agent_id)),
    CONSTRAINT withdrawal_requests_requested_amount_check CHECK ((requested_amount > (0)::numeric)),
    CONSTRAINT withdrawal_requests_status_check CHECK ((status = ANY (ARRAY['SUBMITTED'::text, 'PARENT_REVIEW'::text, 'ADMIN_REVIEW'::text, 'ADMIN_APPROVED'::text, 'ADMIN_REJECTED'::text, 'PARENT_FINAL_APPROVAL'::text, 'PARENT_FINAL_REJECTED'::text, 'APPROVED_FOR_PAYMENT'::text, 'PAID'::text, 'CANCELLED'::text])))
);


ALTER TABLE public.withdrawal_requests OWNER TO ghhf_owner;

--
-- Name: agent_sub_agent_directory; Type: VIEW; Schema: public; Owner: ghhf_owner
--

CREATE VIEW public.agent_sub_agent_directory AS
 SELECT sap.user_id AS sub_agent_id,
    u.full_name AS sub_agent_name,
    u.email AS sub_agent_email,
    u.active AS sub_agent_active,
    sap.agent_number,
    sap.phone,
    sap.address,
    sap.created_at AS joining_date,
    ap.user_id AS parent_agent_id,
    pa.full_name AS parent_agent_name,
    pa.email AS parent_agent_email,
    mv.status AS kyc_status,
    COALESCE(mem.member_count, (0)::bigint) AS registered_members,
    COALESCE(col.collection_count, (0)::bigint) AS total_collections,
    COALESCE(col.approved_amount, (0)::numeric) AS approved_collection_amount,
    COALESCE(wd.lifetime_earnings, (0)::numeric) AS total_incentive_earned,
    COALESCE(wd.direct_member_earnings, (0)::numeric) AS direct_member_incentives,
    COALESCE(wd.network_earnings, (0)::numeric) AS network_incentives,
    COALESCE(wd.pending_balance, (0)::numeric) AS pending_incentive_balance,
    COALESCE(wd.approved_balance, (0)::numeric) AS approved_incentive_balance,
    COALESCE(wd.available_balance, (0)::numeric) AS available_incentive_balance,
    COALESCE(wd.reserved_withdrawal_amount, (0)::numeric) AS reserved_withdrawal_amount,
    COALESCE(wd.total_withdrawn, (0)::numeric) AS total_withdrawn,
    (COALESCE(((ir.rules_json -> 'ruleC'::text) ->> 'subAgentPercentFirst20'::text), '9'::text))::integer AS current_incentive_rate_first_month,
    (COALESCE(((ir.rules_json -> 'ruleC'::text) ->> 'subAgentPercentAfter20'::text), '5'::text))::integer AS current_incentive_rate_after_month,
    ap.first_month_end,
    ap.sub_agent_member_count_first_month,
    ap.total_sub_agent_member_count,
    COALESCE(wd_pending.pending_count, (0)::bigint) AS pending_withdrawals,
    COALESCE(wd_pending.pending_amount, (0)::numeric) AS pending_withdrawal_amount,
    COALESCE(wd_approved.approved_count, (0)::bigint) AS approved_withdrawals,
    COALESCE(wd_approved.approved_amount, (0)::numeric) AS approved_withdrawal_amount,
    COALESCE(parent_1pct.total_1pct, (0)::numeric) AS parent_agent_1pct_earnings
   FROM (((((((((((public.agent_profiles sap
     JOIN public.users u ON ((u.id = sap.user_id)))
     LEFT JOIN public.agent_profiles ap ON ((ap.user_id = sap.parent_agent_id)))
     LEFT JOIN public.users pa ON ((pa.id = ap.user_id)))
     LEFT JOIN public.member_verifications mv ON ((mv.user_id = sap.user_id)))
     LEFT JOIN ( SELECT member_profiles.registered_via_sub_agent_id,
            count(*) AS member_count
           FROM public.member_profiles
          WHERE (member_profiles.registered_via_sub_agent_id IS NOT NULL)
          GROUP BY member_profiles.registered_via_sub_agent_id) mem ON ((mem.registered_via_sub_agent_id = sap.user_id)))
     LEFT JOIN ( SELECT COALESCE(c.cash_custody_agent_id, sap2.parent_agent_id, c.collector_id) AS sub_agent_id,
            count(*) AS collection_count,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'APPROVED'::text)), (0)::numeric) AS approved_amount
           FROM (public.financial_collections c
             LEFT JOIN public.agent_profiles sap2 ON ((sap2.user_id = c.collector_id)))
          WHERE (((c.status)::text <> 'CANCELLED'::text) AND (c.collector_id IN ( SELECT users.id
                   FROM public.users
                  WHERE ((users.role_code)::text = 'SUB_AGENT'::text))))
          GROUP BY COALESCE(c.cash_custody_agent_id, sap2.parent_agent_id, c.collector_id)) col ON ((col.sub_agent_id = sap.user_id)))
     LEFT JOIN public.incentive_wallets wd ON ((wd.user_id = sap.user_id)))
     LEFT JOIN public.incentive_rules ir ON ((ir.version = ( SELECT max(incentive_rules.version) AS max
           FROM public.incentive_rules
          WHERE (incentive_rules.activated_at IS NOT NULL)))))
     LEFT JOIN ( SELECT withdrawal_requests.sub_agent_id,
            count(*) AS pending_count,
            sum(withdrawal_requests.requested_amount) AS pending_amount
           FROM public.withdrawal_requests
          WHERE (withdrawal_requests.status = ANY (ARRAY['SUBMITTED'::text, 'PARENT_REVIEW'::text, 'ADMIN_REVIEW'::text, 'ADMIN_APPROVED'::text, 'PARENT_FINAL_APPROVAL'::text]))
          GROUP BY withdrawal_requests.sub_agent_id) wd_pending ON ((wd_pending.sub_agent_id = sap.user_id)))
     LEFT JOIN ( SELECT withdrawal_requests.sub_agent_id,
            count(*) AS approved_count,
            sum(withdrawal_requests.requested_amount) AS approved_amount
           FROM public.withdrawal_requests
          WHERE (withdrawal_requests.status = ANY (ARRAY['APPROVED_FOR_PAYMENT'::text, 'PAID'::text]))
          GROUP BY withdrawal_requests.sub_agent_id) wd_approved ON ((wd_approved.sub_agent_id = sap.user_id)))
     LEFT JOIN ( SELECT il.related_sub_agent_id,
            sum(il.amount) AS total_1pct
           FROM public.incentive_ledger il
          WHERE ((il.entry_type = 'PARENT_AGENT_NETWORK'::text) AND (il.status = 'APPROVED'::text))
          GROUP BY il.related_sub_agent_id) parent_1pct ON ((parent_1pct.related_sub_agent_id = sap.user_id)));


ALTER VIEW public.agent_sub_agent_directory OWNER TO ghhf_owner;

--
-- Name: agent_sub_agent_directory(uuid, uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.agent_sub_agent_directory(actor uuid, session_id uuid, target uuid) RETURNS SETOF public.agent_sub_agent_directory
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT d.* FROM public.agent_sub_agent_directory d
 WHERE d.sub_agent_id=$3 AND d.parent_agent_id=$1
 AND EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='AGENT')
$_$;


ALTER FUNCTION ghhf_workspace.agent_sub_agent_directory(actor uuid, session_id uuid, target uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: attendance_evidence_file(uuid, uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.attendance_evidence_file(actor uuid, session_id uuid, target uuid) RETURNS TABLE(content bytea, mime_type text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT e.content,e.mime_type FROM public.employee_attendance_evidence e
 JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE e.id=$3 AND e.content IS NOT NULL AND e.mime_type IN ('image/jpeg','image/png')
 AND (a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND EXISTS(
 SELECT FROM public.users u JOIN public.designations d ON d.id=u.designation_id AND d.active AND d.name='HR'
 JOIN public.user_permissions p ON p.user_id=u.id AND p.permission_code='EMPLOYEE_RECORD_ATTENDANCE'
 WHERE u.id=a.id)))
$_$;


ALTER FUNCTION ghhf_workspace.attendance_evidence_file(actor uuid, session_id uuid, target uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: benefit_evidence(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.benefit_evidence(uuid, uuid) RETURNS TABLE(claim_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT e.claim_id FROM public.benefit_evidence e
 WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.benefit_evidence(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: broadcast_deliveries(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.broadcast_deliveries(uuid, uuid) RETURNS TABLE(id uuid, job_id uuid, campaign_id uuid, user_id uuid, channel text, status text, provider_code text, attempt_count integer, error_message text, delivered_at timestamp with time zone, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.job_id,t.campaign_id,t.user_id,t.channel,t.status,t.provider_code,t.attempt_count,t.error_message,t.delivered_at,t.created_at
 FROM public.broadcast_deliveries t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.broadcast_deliveries(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: broadcast_jobs(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.broadcast_jobs(uuid, uuid) RETURNS TABLE(id uuid, campaign_id uuid, channel text, scheduled_at timestamp with time zone, status text, attempts integer, last_error text, completed_at timestamp with time zone, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.campaign_id,t.channel,t.scheduled_at,t.status,t.attempts,t.last_error,t.completed_at,t.created_at
 FROM public.broadcast_jobs t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.broadcast_jobs(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: broadcast_message_templates(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.broadcast_message_templates(uuid, uuid) RETURNS TABLE(id uuid, template_key text, version integer, channel text, subject text, body text, active boolean, created_by uuid, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.template_key,t.version,t.channel,t.subject,t.body,t.active,t.created_by,t.approved_by,t.approved_at,t.created_at
 FROM public.broadcast_message_templates t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.broadcast_message_templates(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: broadcast_settings(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.broadcast_settings(uuid, uuid) RETURNS TABLE(setting_key text, setting_value jsonb, updated_by uuid, updated_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.setting_key,t.setting_value,t.updated_by,t.updated_at
 FROM public.broadcast_settings t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.broadcast_settings(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: campaign_classification_history(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.campaign_classification_history(uuid, uuid) RETURNS TABLE(campaign_id uuid, classified_at timestamp with time zone, actor_id uuid, reason text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.campaign_id,t.classified_at,t.actor_id,t.reason
 FROM public.campaign_classification_history t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.campaign_classification_history(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: campaign_popup_history(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.campaign_popup_history(uuid, uuid) RETURNS TABLE(campaign_id uuid, user_id uuid, display_count integer, last_displayed_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.campaign_id,t.user_id,t.display_count,t.last_displayed_at
 FROM public.campaign_popup_history t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.campaign_popup_history(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: cms_media_change(uuid, uuid, uuid, text, text, text, text, text, boolean); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_cms_lifecycle_writer
--

CREATE FUNCTION ghhf_workspace.cms_media_change(actor uuid, sid uuid, target uuid, heading text, descr text, alt text, cat text, vis text, retire boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE archived timestamptz; item jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code='ADMIN')
 THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF coalesce(length(btrim(heading)),0) NOT BETWEEN 1 AND 180 OR length(descr)>1000 OR length(alt)>180 OR length(cat)>80
 OR vis IS NULL OR vis NOT IN ('INHERIT','PRIVATE','PUBLIC_ELIGIBLE') THEN RAISE EXCEPTION 'Invalid metadata' USING ERRCODE='22023'; END IF;
 SELECT archived_at INTO archived FROM public.workspace_media WHERE id=target AND module_key='cms' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Missing media' USING ERRCODE='P1203'; END IF;
 IF archived IS NOT NULL THEN RAISE EXCEPTION 'Archived media' USING ERRCODE='P1204'; END IF;
 IF (retire OR vis='PRIVATE') AND EXISTS(SELECT FROM public.workspace_records WHERE module_key='cms' AND status='PUBLISHED'
 AND payload->>'website_visibility'='PUBLIC_WEBSITE' AND target::text IN
 (payload->>'website_mobile_image_id',payload->>'website_public_image_id',payload->>'website_public_pdf_id'))
 THEN RAISE EXCEPTION 'Media in use' USING ERRCODE='P1205'; END IF;
 UPDATE public.workspace_media SET title=heading,description=descr,alt_text=alt,category=cat,visibility=vis,
 archived_at=CASE WHEN retire THEN now() ELSE NULL END WHERE id=target AND module_key='cms'
 RETURNING jsonb_build_object('id',id,'title',title,'description',description,'alt_text',alt_text,'category',category,'visibility',visibility,'archived_at',archived_at) INTO STRICT item;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
 VALUES(actor,CASE WHEN retire THEN 'CMS_MEDIA_ARCHIVED' ELSE 'CMS_MEDIA_UPDATED' END,'workspace_media',target::text,jsonb_build_object('visibility',vis));
 RETURN item;
END $$;


ALTER FUNCTION ghhf_workspace.cms_media_change(actor uuid, sid uuid, target uuid, heading text, descr text, alt text, cat text, vis text, retire boolean) OWNER TO ghhf_cms_lifecycle_writer;

--
-- Name: workspace_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.workspace_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    module_key text NOT NULL,
    title text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    owner uuid NOT NULL,
    assigned_to uuid,
    due_date date,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    submitted_at timestamp with time zone,
    approved_at timestamp with time zone,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_records_check CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at >= starts_at))),
    CONSTRAINT workspace_records_module_key_check CHECK ((module_key = ANY (ARRAY['claims'::text, 'withdrawals'::text, 'benefits'::text, 'his-claims'::text, 'events'::text, 'event-bookings'::text, 'event-attendance'::text, 'complaints'::text, 'benefit-rules'::text, 'broadcasts'::text, 'broadcast-providers'::text, 'cms'::text, 'global-settings'::text, 'user-permissions'::text, 'activity'::text]))),
    CONSTRAINT workspace_records_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT workspace_records_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'SUBMITTED'::text, 'APPROVED'::text, 'REJECTED'::text, 'PUBLISHED'::text, 'UNPUBLISHED'::text, 'RESOLVED'::text, 'ARCHIVED'::text, 'OPEN'::text, 'BOOKED'::text]))),
    CONSTRAINT workspace_records_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 200)))
);


ALTER TABLE public.workspace_records OWNER TO ghhf_owner;

--
-- Name: cms_transition(uuid, uuid, uuid, timestamp with time zone, text, text); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_cms_lifecycle_writer
--

CREATE FUNCTION ghhf_workspace.cms_transition(actor uuid, sid uuid, target uuid, expected timestamp with time zone, op text, note text) RETURNS public.workspace_records
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
DECLARE prior public.workspace_records; saved public.workspace_records; dest text; doc jsonb; k text;
 omit text[] := ARRAY['created_by','updated_by','submitted_at','approved_at','resolved_at','created_at','updated_at'];
BEGIN
 IF NOT EXISTS(SELECT FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code='ADMIN')
 THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM public.workspace_records WHERE id=target AND module_key='cms' FOR UPDATE;
 dest:=CASE
  WHEN op='submit' AND prior.status='DRAFT' THEN 'SUBMITTED'
  WHEN op='approve' AND prior.status='SUBMITTED' THEN 'APPROVED'
  WHEN op='reject' AND prior.status='SUBMITTED' AND nullif(btrim(note),'') IS NOT NULL THEN 'REJECTED'
  WHEN op='publish' AND prior.status IN ('DRAFT','APPROVED','UNPUBLISHED') THEN 'PUBLISHED'
  WHEN op='unpublish' AND prior.status='PUBLISHED' THEN 'UNPUBLISHED'
  WHEN op='archive' AND prior.status IN ('DRAFT','REJECTED','RESOLVED','UNPUBLISHED') THEN 'ARCHIVED'
 END;
 IF dest IS NULL OR expected IS DISTINCT FROM prior.updated_at OR length(note)>500
 THEN RAISE EXCEPTION 'Invalid or stale transition' USING ERRCODE='P1201'; END IF;
 doc:=prior.payload;
 IF op='publish' THEN
 IF doc->>'website_visibility'='PUBLIC_WEBSITE' THEN
   IF (doc->>'website_slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(doc->>'website_slug')<=100
    AND doc->>'website_collection' IN ('management','team','projects','impact','gallery','news','achievements','certifications','testimonials','transparency','beti-yojana','shaadi-yojana','campaigns','events','contact','announcements','hero','homepage','work','about','president','mission','objectives','solutions','company','social','navigation','footer','seo')
    AND jsonb_typeof(doc->'summary')='string' AND length(btrim(doc->>'summary')) BETWEEN 1 AND 600
    AND jsonb_typeof(doc->'body')='string' AND length(doc->>'body')<=12000
    AND (nullif(doc->>'website_mobile_image_id','') IS NULL OR doc->>'website_collection'='hero')
    AND (nullif(doc->>'website_public_pdf_id','') IS NULL OR doc->>'website_collection'='certifications')
    AND (nullif(doc->>'website_href','') IS NULL OR doc->>'website_href' ~ '^/[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)?$')) IS NOT TRUE
   THEN RAISE EXCEPTION 'Invalid publication' USING ERRCODE='22023'; END IF;
   PERFORM pg_advisory_xact_lock(hashtext(doc->>'website_collection'),hashtext(doc->>'website_slug'));
   IF EXISTS(SELECT FROM public.workspace_records WHERE module_key='cms' AND status='PUBLISHED' AND id<>target
    AND payload->>'website_visibility'='PUBLIC_WEBSITE' AND payload->>'website_collection'=doc->>'website_collection'
    AND payload->>'website_slug'=doc->>'website_slug')
   THEN RAISE EXCEPTION 'Slug conflict' USING ERRCODE='P1202'; END IF;
 END IF;
 FOREACH k IN ARRAY ARRAY['website_public_image_id','website_mobile_image_id','website_public_pdf_id','private_media_id'] LOOP
   IF nullif(doc->>k,'') IS NULL THEN CONTINUE; END IF;
   PERFORM m.id FROM public.workspace_media m WHERE m.id=(doc->>k)::uuid AND m.module_key='cms'
    AND m.archived_at IS NULL AND (k='private_media_id' OR (m.visibility<>'PRIVATE' AND
     CASE WHEN k='website_public_pdf_id' THEN m.mime_type='application/pdf'
          ELSE m.mime_type IN ('image/png','image/jpeg','image/webp') END)) FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Invalid media' USING ERRCODE='P1192'; END IF;
 END LOOP;

 END IF;
 UPDATE public.workspace_records SET status=dest,updated_by=actor,updated_at=clock_timestamp(),
 submitted_at=CASE WHEN dest='SUBMITTED' THEN now() ELSE submitted_at END,
 approved_at=CASE WHEN dest='APPROVED' THEN now() ELSE approved_at END
 WHERE id=target AND module_key='cms' RETURNING * INTO STRICT saved;
 INSERT INTO public.workspace_history(record_id,module_key,actor_id,action,old_value,new_value,reason)
 VALUES(target,'cms',actor,upper(op),to_jsonb(prior)-omit,to_jsonb(saved)-omit,note);
 RETURN saved;
END $_$;


ALTER FUNCTION ghhf_workspace.cms_transition(actor uuid, sid uuid, target uuid, expected timestamp with time zone, op text, note text) OWNER TO ghhf_cms_lifecycle_writer;

--
-- Name: death_claims(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.death_claims(uuid, uuid) RETURNS TABLE(id uuid, application_reference text, status text, requester_role text, death_date date, created_at timestamp with time zone, updated_at timestamp with time zone, is_late boolean, requester_id uuid, deceased_user_id uuid, assigned_agent_id uuid, current_holder_role text, current_holder_id uuid, deceased_name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.application_reference,t.status,t.requester_role,t.death_date,t.created_at,t.updated_at,t.is_late,t.requester_id,t.deceased_user_id,t.assigned_agent_id,t.current_holder_role,t.current_holder_id,t.form_details->>'deceased_name'
 FROM public.death_claims t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.death_claims(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: donation_broadcast_audit; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.donation_broadcast_audit (
    id bigint NOT NULL,
    actor_id uuid,
    entity_type text NOT NULL,
    entity_id uuid,
    action text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT donation_broadcast_audit_metadata_check CHECK ((jsonb_typeof(metadata) = 'object'::text))
);


ALTER TABLE public.donation_broadcast_audit OWNER TO ghhf_owner;

--
-- Name: donation_broadcast_audit(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.donation_broadcast_audit(uuid, uuid) RETURNS SETOF public.donation_broadcast_audit
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.donation_broadcast_audit t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.donation_broadcast_audit(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: donation_request_files; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.donation_request_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    is_campaign_image boolean DEFAULT false NOT NULL,
    file_data bytea NOT NULL,
    file_size integer NOT NULL,
    sha256 text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT donation_request_files_check CHECK ((octet_length(file_data) = file_size)),
    CONSTRAINT donation_request_files_file_size_check CHECK (((file_size >= 1) AND (file_size <= 5242880))),
    CONSTRAINT donation_request_files_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'application/pdf'::text]))),
    CONSTRAINT donation_request_files_original_name_check CHECK (((length(btrim(original_name)) >= 1) AND (length(btrim(original_name)) <= 255))),
    CONSTRAINT donation_request_files_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))
);


ALTER TABLE public.donation_request_files OWNER TO ghhf_owner;

--
-- Name: donation_request_files(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.donation_request_files(uuid, uuid) RETURNS SETOF public.donation_request_files
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.donation_request_files t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.donation_request_files(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_attendance; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_attendance (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    attendance_date date NOT NULL,
    check_in timestamp with time zone,
    check_out timestamp with time zone,
    recorded_break_minutes integer DEFAULT 0,
    scheduled_duration_minutes integer,
    calculated_work_minutes integer,
    calculated_overtime_minutes integer,
    attendance_status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    capture_method character varying(30),
    recording_actor_id uuid,
    verification_actor_id uuid,
    photo_evidence_id uuid,
    gps_latitude double precision,
    gps_longitude double precision,
    gps_accuracy_meters double precision,
    evidence_captured_at timestamp with time zone,
    server_received_at timestamp with time zone DEFAULT now() NOT NULL,
    authorized_location_id uuid,
    geofence_passed boolean,
    exception_reason text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_attendance_status_check CHECK (((attendance_status)::text = ANY ((ARRAY['present'::character varying, 'absent'::character varying, 'half_day'::character varying, 'late'::character varying, 'on_leave'::character varying, 'weekly_off'::character varying, 'holiday'::character varying, 'pending'::character varying, 'exception_review'::character varying])::text[])))
);


ALTER TABLE public.employee_attendance OWNER TO ghhf_owner;

--
-- Name: employee_attendance(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_attendance(uuid, uuid) RETURNS SETOF public.employee_attendance
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_attendance t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.user_id=a.id)
$_$;


ALTER FUNCTION ghhf_workspace.employee_attendance(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_attendance_evidence(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_attendance_evidence(uuid, uuid) RETURNS TABLE(id uuid, attendance_id uuid, uploaded_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.attendance_id,t.uploaded_at
 FROM public.employee_attendance_evidence t WHERE t.content IS NOT NULL AND EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.employee_attendance_evidence(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_documents(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_documents(actor uuid, session_id uuid) RETURNS TABLE(id uuid, employee_id uuid, document_type character varying, title character varying, document_status character varying, original_name text, mime_type text, document_reference text, issued_at timestamp with time zone, version integer, created_at timestamp with time zone, content bytea)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT d.id,d.employee_id,d.document_type,d.title,d.document_status,d.original_name,d.mime_type,d.document_reference,d.issued_at,d.version,d.created_at,
 CASE WHEN a.role_code='ADMIN' OR d.document_status='issued' THEN d.content END
 FROM public.employee_documents d JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND d.employee_id=a.id)
$_$;


ALTER FUNCTION ghhf_workspace.employee_documents(actor uuid, session_id uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_incentive_records(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_incentive_records(uuid, uuid) RETURNS TABLE(id uuid, employee_id uuid, calculated_amount numeric, approval_status character varying, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.employee_id,t.calculated_amount,t.approval_status,t.created_at
 FROM public.employee_incentive_records t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.employee_incentive_records(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_leave_allocations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_leave_allocations (
    request_id uuid NOT NULL,
    period date NOT NULL,
    days numeric(5,2) NOT NULL,
    policy_id uuid,
    allowance_snapshot integer,
    CONSTRAINT employee_leave_allocations_allowance_snapshot_check CHECK ((allowance_snapshot >= 0)),
    CONSTRAINT employee_leave_allocations_check CHECK (((policy_id IS NULL) = (allowance_snapshot IS NULL))),
    CONSTRAINT employee_leave_allocations_days_check CHECK ((days > (0)::numeric)),
    CONSTRAINT employee_leave_allocations_period_check CHECK ((EXTRACT(day FROM period) = (1)::numeric))
);


ALTER TABLE public.employee_leave_allocations OWNER TO ghhf_owner;

--
-- Name: employee_leave_allocations(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_leave_allocations(uuid, uuid) RETURNS SETOF public.employee_leave_allocations
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_leave_allocations t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND EXISTS(SELECT FROM public.employee_leave_requests r WHERE r.id=t.request_id AND r.employee_id=a.id))
$_$;


ALTER FUNCTION ghhf_workspace.employee_leave_allocations(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_leave_policies; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_leave_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid,
    leave_type_id uuid NOT NULL,
    monthly_allowance integer DEFAULT 0 NOT NULL,
    effective_from date DEFAULT CURRENT_DATE NOT NULL,
    effective_to date,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_leave_policies OWNER TO ghhf_owner;

--
-- Name: employee_leave_policies(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_leave_policies(uuid, uuid) RETURNS SETOF public.employee_leave_policies
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_leave_policies t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.active AND (t.employee_id IS NULL OR t.employee_id=a.id))
$_$;


ALTER FUNCTION ghhf_workspace.employee_leave_policies(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_leave_requests; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_leave_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    leave_type_id uuid NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    requested_duration numeric(5,2) NOT NULL,
    reason text NOT NULL,
    supporting_documents jsonb DEFAULT '[]'::jsonb NOT NULL,
    submission_timestamp timestamp with time zone DEFAULT now() NOT NULL,
    approval_remarks text,
    status character varying(30) DEFAULT 'draft'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_leave_requests_status_check CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::text[])))
);


ALTER TABLE public.employee_leave_requests OWNER TO ghhf_owner;

--
-- Name: employee_leave_requests(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_leave_requests(uuid, uuid) RETURNS SETOF public.employee_leave_requests
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_leave_requests t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.employee_id=a.id)
$_$;


ALTER FUNCTION ghhf_workspace.employee_leave_requests(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_leave_types; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_leave_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    code character varying(30) NOT NULL,
    description text,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_leave_types OWNER TO ghhf_owner;

--
-- Name: employee_leave_types(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_leave_types(uuid, uuid) RETURNS SETOF public.employee_leave_types
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_leave_types t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.active)
$_$;


ALTER FUNCTION ghhf_workspace.employee_leave_types(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_own_incentives(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_own_incentives(actor uuid, session_id uuid) RETURNS TABLE(id uuid, rule_name text, calculated_amount numeric, approval_status character varying, approval_at timestamp with time zone, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT r.id,p.calculation_method,r.calculated_amount,r.approval_status,r.approval_at,r.created_at
 FROM public.employee_incentive_records r JOIN public.employee_incentive_rules p ON p.id=r.incentive_rule_id
 JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='EMPLOYEE' AND r.employee_id=a.id
$_$;


ALTER FUNCTION ghhf_workspace.employee_own_incentives(actor uuid, session_id uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_salary_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_salary_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    salary_month text NOT NULL,
    salary_configuration_version text NOT NULL,
    basic_salary numeric(18,2) DEFAULT 0 NOT NULL,
    allowances numeric(18,2) DEFAULT 0 NOT NULL,
    approved_incentive_components numeric(18,2) DEFAULT 0 NOT NULL,
    recorded_deductions numeric(18,2) DEFAULT 0 NOT NULL,
    gross_earnings numeric(18,2) DEFAULT 0 NOT NULL,
    net_earnings numeric(18,2) DEFAULT 0 NOT NULL,
    approval_status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    payment_status character varying(30) DEFAULT 'unpaid'::character varying NOT NULL,
    actual_payment_reference text,
    supporting_evidence jsonb DEFAULT '[]'::jsonb NOT NULL,
    recorded_by uuid,
    approved_by uuid,
    approved_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_salary_records_approval_check CHECK (((approval_status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);


ALTER TABLE public.employee_salary_records OWNER TO ghhf_owner;

--
-- Name: employee_salary_records(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_salary_records(uuid, uuid) RETURNS SETOF public.employee_salary_records
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_salary_records t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.employee_id=a.id AND t.approval_status='approved')
$_$;


ALTER FUNCTION ghhf_workspace.employee_salary_records(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_task_updates(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_task_updates(actor uuid, session_id uuid) RETURNS TABLE(id uuid, task_id uuid, updated_by uuid, progress_percentage integer, status text, review_remarks text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.task_id,t.updated_by,t.progress_percentage,t.status,t.review_remarks,t.created_at
 FROM public.employee_task_updates t JOIN public.employee_tasks task ON task.id=t.task_id
 JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND task.assigned_to=a.id)
$_$;


ALTER FUNCTION ghhf_workspace.employee_task_updates(actor uuid, session_id uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_tasks; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_title character varying(255) NOT NULL,
    task_description text,
    assigned_to uuid NOT NULL,
    assigned_by uuid NOT NULL,
    priority character varying(30) DEFAULT 'medium'::character varying NOT NULL,
    start_date timestamp with time zone DEFAULT now() NOT NULL,
    deadline timestamp with time zone NOT NULL,
    status character varying(30) DEFAULT 'assigned'::character varying NOT NULL,
    supporting_attachments jsonb DEFAULT '[]'::jsonb NOT NULL,
    submission_evidence jsonb DEFAULT '[]'::jsonb NOT NULL,
    review_remarks text,
    final_approval_actor_id uuid,
    final_approval_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT employee_tasks_status_check CHECK (((status)::text = ANY ((ARRAY['assigned'::character varying, 'accepted'::character varying, 'in_progress'::character varying, 'submitted_for_approval'::character varying, 'completed'::character varying, 'returned_for_correction'::character varying, 'cancelled'::character varying])::text[])))
);


ALTER TABLE public.employee_tasks OWNER TO ghhf_owner;

--
-- Name: employee_tasks(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_tasks(uuid, uuid) RETURNS SETOF public.employee_tasks
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.employee_tasks t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' OR (a.role_code='EMPLOYEE' AND t.assigned_to=a.id)
$_$;


ALTER FUNCTION ghhf_workspace.employee_tasks(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: employee_work_report_evidence(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.employee_work_report_evidence(uuid, uuid) RETURNS TABLE(report_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.report_id FROM public.employee_work_report_evidence t WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.employee_work_report_evidence(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: his_benefit_rules; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.his_benefit_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    rule_key text NOT NULL,
    version integer NOT NULL,
    title text NOT NULL,
    calculation_type text NOT NULL,
    calculation_config jsonb NOT NULL,
    eligibility_config jsonb NOT NULL,
    effective_from date NOT NULL,
    effective_until date,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_by uuid NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT his_benefit_rules_calculation_config_check CHECK ((jsonb_typeof(calculation_config) = 'object'::text)),
    CONSTRAINT his_benefit_rules_calculation_type_check CHECK ((calculation_type = ANY (ARRAY['FIXED'::text, 'PERCENTAGE'::text, 'TARGET'::text, 'SLAB'::text]))),
    CONSTRAINT his_benefit_rules_check CHECK (((effective_until IS NULL) OR (effective_until >= effective_from))),
    CONSTRAINT his_benefit_rules_check1 CHECK (((approved_by IS NULL) OR (approved_by <> created_by))),
    CONSTRAINT his_benefit_rules_eligibility_config_check CHECK ((jsonb_typeof(eligibility_config) = 'object'::text)),
    CONSTRAINT his_benefit_rules_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'APPROVED'::text, 'ARCHIVED'::text]))),
    CONSTRAINT his_benefit_rules_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 200))),
    CONSTRAINT his_benefit_rules_version_check CHECK ((version > 0))
);


ALTER TABLE public.his_benefit_rules OWNER TO ghhf_owner;

--
-- Name: his_benefit_rules(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.his_benefit_rules(uuid, uuid) RETURNS SETOF public.his_benefit_rules
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.his_benefit_rules t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.his_benefit_rules(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: his_claim_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.his_claim_history (
    id bigint NOT NULL,
    claim_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    old_value jsonb,
    new_value jsonb NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.his_claim_history OWNER TO ghhf_owner;

--
-- Name: his_claim_history(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.his_claim_history(uuid, uuid) RETURNS SETOF public.his_claim_history
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT h.* FROM public.his_claim_history h
 WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.his_claim_history(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: history(uuid, uuid, text, uuid, boolean); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_workspace_owner
--

CREATE FUNCTION ghhf_workspace.history(actor uuid, session_id uuid, module_arg text, record_arg uuid, include_fixtures boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  result jsonb;
BEGIN
  IF record_arg IS NULL OR (ghhf_workspace.records(actor,session_id,module_arg,record_arg,NULL,NULL,1,0,include_fixtures)->>'total')::integer<>1
  THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.created_at,h.id),'[]'::jsonb) INTO result
  FROM public.workspace_history h WHERE h.record_id=record_arg AND h.module_key=module_arg;
  RETURN result;
END
$$;


ALTER FUNCTION ghhf_workspace.history(actor uuid, session_id uuid, module_arg text, record_arg uuid, include_fixtures boolean) OWNER TO ghhf_workspace_owner;

--
-- Name: internal_broadcast_control(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.internal_broadcast_control(uuid, uuid) RETURNS TABLE(id integer, enabled boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.id,t.enabled FROM public.internal_broadcast_control t WHERE t.id=1 AND EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.internal_broadcast_control(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: permission_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.permission_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    permission_code text NOT NULL,
    action text NOT NULL,
    changed_by uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT permission_history_action_check CHECK ((action = ANY (ARRAY['GRANT'::text, 'REVOKE'::text])))
);


ALTER TABLE public.permission_history OWNER TO ghhf_owner;

--
-- Name: permission_history(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.permission_history(uuid, uuid) RETURNS SETOF public.permission_history
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.permission_history t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.permission_history(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: records(uuid, uuid, text, uuid, text, text, integer, bigint, boolean); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_workspace_owner
--

CREATE FUNCTION ghhf_workspace.records(actor uuid, session_id uuid, module_arg text, record_arg uuid, search_arg text, status_arg text, limit_arg integer, offset_arg bigint, include_fixtures boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  scope_arg text := ghhf_workspace.scope(actor,session_id,module_arg);
  fixture_allowed boolean;
  result jsonb;
BEGIN
  IF limit_arg IS NULL OR limit_arg NOT BETWEEN 1 AND 100 OR offset_arg IS NULL OR offset_arg<0 OR
    length(search_arg)>200 OR length(status_arg)>20 THEN
    RAISE EXCEPTION 'Invalid workspace page or filter' USING ERRCODE='22023';
  END IF;
  fixture_allowed := include_fixtures IS TRUE AND EXISTS(
    SELECT FROM ghhf_auth.session_actor(actor,session_id) a WHERE a.role_code='ADMIN');
  WITH filtered AS (
    SELECT r.* FROM public.workspace_records r
    WHERE r.module_key=module_arg AND (scope_arg='ALL' OR r.owner=actor)
      AND (record_arg IS NULL OR r.id=record_arg)
      AND (search_arg IS NULL OR search_arg='' OR r.title ILIKE '%'||search_arg||'%' OR r.payload::text ILIKE '%'||search_arg||'%')
      AND (status_arg IS NULL OR r.status=status_arg)
      AND public.qa_fixture_visible('workspace',r.id,fixture_allowed)
      AND public.qa_fixture_visible('withdrawal',r.id,fixture_allowed)
  )
  SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM (
      SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT limit_arg OFFSET offset_arg
    ) p),'[]'::jsonb))
  INTO result;
  RETURN result;
END
$$;


ALTER FUNCTION ghhf_workspace.records(actor uuid, session_id uuid, module_arg text, record_arg uuid, search_arg text, status_arg text, limit_arg integer, offset_arg bigint, include_fixtures boolean) OWNER TO ghhf_workspace_owner;

--
-- Name: save_cms_draft(uuid, uuid, uuid, timestamp with time zone, text, jsonb, date, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_cms_draft119_writer
--

CREATE FUNCTION ghhf_workspace.save_cms_draft(actor uuid, sid uuid, target uuid, expected timestamp with time zone, heading text, doc jsonb, due date, starts timestamp with time zone, ends timestamp with time zone) RETURNS public.workspace_records
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
 prior public.workspace_records;
 saved public.workspace_records;
 k text;
 omit text[] := ARRAY['created_by','updated_by','submitted_at','approved_at','resolved_at','created_at','updated_at'];
BEGIN
 IF NOT EXISTS(SELECT FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code='ADMIN')
 THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF coalesce(length(btrim(heading)),0) NOT BETWEEN 1 AND 200 OR jsonb_typeof(doc) IS DISTINCT FROM 'object'
 OR doc ?| ARRAY['status','owner','assignedTo','requestRole'] OR ends<starts
 OR doc->>'content_type' NOT IN ('PAGE','PROJECT','TESTIMONIAL','CONTACT','CERTIFICATION','ACHIEVEMENT','SLIDER')
 THEN RAISE EXCEPTION 'Invalid CMS draft' USING ERRCODE='22023'; END IF;
 IF target IS NOT NULL THEN
   SELECT * INTO prior FROM public.workspace_records WHERE id=target AND module_key='cms' AND status='DRAFT' FOR UPDATE;
   IF NOT FOUND OR expected IS DISTINCT FROM prior.updated_at THEN
     RAISE EXCEPTION 'Reload draft' USING ERRCODE='P1191';
   END IF;
 END IF;
 FOREACH k IN ARRAY ARRAY['website_public_image_id','website_mobile_image_id','website_public_pdf_id','private_media_id'] LOOP
   IF nullif(doc->>k,'') IS NULL THEN CONTINUE; END IF;
   PERFORM m.id FROM public.workspace_media m WHERE m.id=(doc->>k)::uuid AND m.module_key='cms'
    AND m.archived_at IS NULL AND (k='private_media_id' OR (m.visibility<>'PRIVATE' AND
     CASE WHEN k='website_public_pdf_id' THEN m.mime_type='application/pdf'
          ELSE m.mime_type IN ('image/png','image/jpeg','image/webp') END)) FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Invalid media' USING ERRCODE='P1192'; END IF;
 END LOOP;
 IF target IS NULL THEN
   INSERT INTO public.workspace_records(module_key,title,payload,status,owner,created_by,updated_by,due_date,starts_at,ends_at)
   VALUES ('cms',heading,doc,'DRAFT',actor,actor,actor,due,starts,ends) RETURNING * INTO saved;
 ELSE
   UPDATE public.workspace_records SET title=heading,payload=doc,updated_by=actor,updated_at=clock_timestamp(),
    due_date=due,starts_at=starts,ends_at=ends WHERE id=target AND module_key='cms' AND status='DRAFT' RETURNING * INTO STRICT saved;
 END IF;
 INSERT INTO public.workspace_history(record_id,module_key,actor_id,action,old_value,new_value,reason)
 VALUES(saved.id,'cms',actor,CASE WHEN target IS NULL THEN 'CREATE' ELSE 'UPDATE' END,
 CASE WHEN target IS NOT NULL THEN to_jsonb(prior)-omit END,to_jsonb(saved)-omit,NULL);
 RETURN saved;
END $$;


ALTER FUNCTION ghhf_workspace.save_cms_draft(actor uuid, sid uuid, target uuid, expected timestamp with time zone, heading text, doc jsonb, due date, starts timestamp with time zone, ends timestamp with time zone) OWNER TO ghhf_cms_draft119_writer;

--
-- Name: scope(uuid, uuid, text); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_workspace_owner
--

CREATE FUNCTION ghhf_workspace.scope(actor uuid, session_id uuid, module_arg text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  role_arg text;
BEGIN
  IF module_arg IS NULL OR module_arg NOT IN ('claims','withdrawals','benefits','his-claims','events','event-bookings',
    'event-attendance','complaints','benefit-rules','broadcasts','broadcast-providers','cms','global-settings','user-permissions','activity') THEN
    RAISE EXCEPTION 'Invalid workspace module' USING ERRCODE='22023';
  END IF;
  SELECT role_code INTO role_arg FROM ghhf_auth.session_actor(actor,session_id);
  IF role_arg='ADMIN' THEN RETURN 'ALL'; END IF;
  IF role_arg IN ('MEMBER','AGENT','SUB_AGENT','EMPLOYEE','SUB_ADMIN') AND
    module_arg IN ('claims','withdrawals','benefits','his-claims','event-bookings') THEN RETURN 'OWN'; END IF;
  IF role_arg IN ('SUB_ADMIN','EMPLOYEE') AND module_arg NOT IN
    ('benefit-rules','broadcast-providers','cms','global-settings','user-permissions','event-attendance') AND
    EXISTS(SELECT FROM public.user_permissions p WHERE p.user_id=actor AND p.permission_code='workspace.'||module_arg||'.read')
  THEN RETURN 'ALL'; END IF;
  RAISE EXCEPTION 'Workspace permission required' USING ERRCODE='42501';
END
$$;


ALTER FUNCTION ghhf_workspace.scope(actor uuid, session_id uuid, module_arg text) OWNER TO ghhf_workspace_owner;

--
-- Name: store_cms_media(uuid, uuid, text, text, bytea); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_cms_media_writer
--

CREATE FUNCTION ghhf_workspace.store_cms_media(actor uuid, sid uuid, fname text, mime text, bytes bytea) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE digest text; item jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM ghhf_auth.session_actor(actor,sid) a WHERE a.id=actor AND a.role_code='ADMIN')
 THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF bytes IS NULL OR octet_length(bytes) NOT BETWEEN 1 AND 5242880 OR
   NOT (CASE mime WHEN 'image/png' THEN substr(bytes,1,8)=decode('89504e470d0a1a0a','hex')
    WHEN 'image/jpeg' THEN substr(bytes,1,3)=decode('ffd8ff','hex')
    WHEN 'application/pdf' THEN substr(bytes,1,5)=decode('255044462d','hex')
    WHEN 'image/webp' THEN substr(bytes,1,4)=decode('52494646','hex') AND substr(bytes,9,4)=decode('57454250','hex')
    ELSE false END)
 THEN RAISE EXCEPTION 'Invalid media' USING ERRCODE='22023'; END IF;
 digest:=encode(sha256(bytes),'hex');
 INSERT INTO public.workspace_media(module_key,original_name,mime_type,file_data,file_size,sha256,uploaded_by)
 VALUES('cms',fname,mime,bytes,octet_length(bytes),digest,actor)
 ON CONFLICT(module_key,sha256) DO NOTHING
 RETURNING jsonb_build_object('id',id,'original_name',original_name,'mime_type',mime_type,'file_size',file_size,'sha256',sha256,'created_at',created_at) INTO item;
 IF FOUND THEN
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata)
   VALUES(actor,'CMS_MEDIA_UPLOADED','workspace_media',item->>'id',jsonb_build_object('sha256',digest,'mimeType',mime));
  RETURN jsonb_build_object('created',true,'item',item);
 END IF;
 SELECT jsonb_build_object('id',id,'original_name',original_name,'mime_type',mime_type,'file_size',file_size,'sha256',sha256,'created_at',created_at)
 INTO item FROM public.workspace_media WHERE module_key='cms' AND sha256=digest AND archived_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable duplicate' USING ERRCODE='23505'; END IF;
 RETURN jsonb_build_object('created',false,'item',item);
END $$;


ALTER FUNCTION ghhf_workspace.store_cms_media(actor uuid, sid uuid, fname text, mime text, bytes bytea) OWNER TO ghhf_cms_media_writer;

--
-- Name: workspace_closure_policies; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.workspace_closure_policies (
    policy_key text NOT NULL,
    configuration jsonb NOT NULL,
    updated_by uuid NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_closure_policies_configuration_check CHECK ((jsonb_typeof(configuration) = 'object'::text)),
    CONSTRAINT workspace_closure_policies_policy_key_check CHECK ((policy_key = ANY (ARRAY['death-claim'::text, 'event-cancellation'::text, 'complaint-reopening'::text])))
);


ALTER TABLE public.workspace_closure_policies OWNER TO ghhf_owner;

--
-- Name: workspace_closure_policies(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.workspace_closure_policies(uuid, uuid) RETURNS SETOF public.workspace_closure_policies
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.workspace_closure_policies t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.workspace_closure_policies(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: workspace_media; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.workspace_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    module_key text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    file_size integer NOT NULL,
    sha256 text NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    title text,
    description text,
    alt_text text,
    category text,
    visibility text DEFAULT 'INHERIT'::text NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT workspace_media_check CHECK ((octet_length(file_data) = file_size)),
    CONSTRAINT workspace_media_file_size_check CHECK (((file_size >= 1) AND (file_size <= 5242880))),
    CONSTRAINT workspace_media_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'application/pdf'::text]))),
    CONSTRAINT workspace_media_module_key_check CHECK ((module_key = 'cms'::text)),
    CONSTRAINT workspace_media_original_name_check CHECK (((length(btrim(original_name)) >= 1) AND (length(btrim(original_name)) <= 255))),
    CONSTRAINT workspace_media_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT workspace_media_visibility_check CHECK ((visibility = ANY (ARRAY['INHERIT'::text, 'PRIVATE'::text, 'PUBLIC_ELIGIBLE'::text])))
);


ALTER TABLE public.workspace_media OWNER TO ghhf_owner;

--
-- Name: workspace_media(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.workspace_media(uuid, uuid) RETURNS SETOF public.workspace_media
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.workspace_media t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.workspace_media(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: yojana_allocations(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.yojana_allocations(uuid, uuid) RETURNS TABLE(id uuid, campaign_id uuid, amount numeric, financial_transaction_id uuid, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT y.id,y.campaign_id,y.amount,y.financial_transaction_id,y.created_at FROM public.yojana_allocations y
 WHERE EXISTS(SELECT FROM ghhf_auth.session_actor($1,$2) a WHERE a.id=$1 AND a.role_code='ADMIN')
$_$;


ALTER FUNCTION ghhf_workspace.yojana_allocations(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: yojana_campaigns; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_campaigns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scheme_id uuid,
    campaign_key text NOT NULL,
    title text NOT NULL,
    target_amount numeric(18,2),
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_by uuid NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    donation_campaign_id uuid,
    CONSTRAINT yojana_campaigns_check CHECK (((ends_at IS NULL) OR (starts_at IS NULL) OR (ends_at > starts_at))),
    CONSTRAINT yojana_campaigns_check1 CHECK (((approved_by IS NULL) OR (approved_by <> created_by))),
    CONSTRAINT yojana_campaigns_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING'::text, 'APPROVED'::text, 'ACTIVE'::text, 'PAUSED'::text, 'COMPLETED'::text, 'CANCELLED'::text]))),
    CONSTRAINT yojana_campaigns_target_amount_check CHECK (((target_amount IS NULL) OR (target_amount > (0)::numeric))),
    CONSTRAINT yojana_campaigns_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 200)))
);


ALTER TABLE public.yojana_campaigns OWNER TO ghhf_owner;

--
-- Name: yojana_campaigns(uuid, uuid); Type: FUNCTION; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

CREATE FUNCTION ghhf_workspace.yojana_campaigns(uuid, uuid) RETURNS SETOF public.yojana_campaigns
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
 SELECT t.* FROM public.yojana_campaigns t JOIN ghhf_auth.session_actor($1,$2) a ON a.id=$1
 WHERE a.role_code='ADMIN' 
$_$;


ALTER FUNCTION ghhf_workspace.yojana_campaigns(uuid, uuid) OWNER TO ghhf_dashboard_reader;

--
-- Name: active_finance_admin(uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.active_finance_admin(actor uuid) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog'
    AS $$
  SELECT EXISTS(SELECT FROM public.users u WHERE u.id=actor AND u.active AND u.role_code='ADMIN')
$$;


ALTER FUNCTION public.active_finance_admin(actor uuid) OWNER TO ghhf_owner;

--
-- Name: audit_withdrawal_workflow(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.audit_withdrawal_workflow() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_action TEXT;
    v_from_status TEXT;
    v_to_status TEXT;
    v_reason TEXT;
    v_actor UUID;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_action := 'SUBMITTED';
        v_from_status := NULL;
        v_to_status := NEW.status;
        v_reason := NEW.reason;
        v_actor := NEW.sub_agent_id;
    ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
        v_from_status := OLD.status;
        v_to_status := NEW.status;
        
        CASE NEW.status
            WHEN 'PARENT_REVIEW' THEN
                v_action := 'PARENT_REVIEW_STARTED';
                v_actor := NEW.parent_agent_reviewed_by;
                v_reason := NEW.parent_agent_review_reason;
            WHEN 'ADMIN_REVIEW' THEN
                v_action := 'PARENT_FORWARDED_TO_ADMIN';
                v_actor := NEW.parent_agent_reviewed_by;
                v_reason := NEW.parent_agent_review_reason;
            WHEN 'ADMIN_APPROVED' THEN
                v_action := 'ADMIN_APPROVED';
                v_actor := NEW.admin_reviewed_by;
                v_reason := NEW.admin_review_reason;
            WHEN 'ADMIN_REJECTED' THEN
                v_action := 'ADMIN_REJECTED';
                v_actor := NEW.admin_reviewed_by;
                v_reason := NEW.admin_review_reason;
            WHEN 'PARENT_FINAL_APPROVAL' THEN
                v_action := 'PARENT_FINAL_APPROVED';
                v_actor := NEW.parent_final_approved_by;
                v_reason := NEW.parent_final_reason;
            WHEN 'PARENT_FINAL_REJECTED' THEN
                v_action := 'PARENT_FINAL_REJECTED';
                v_actor := NEW.parent_final_approved_by;
                v_reason := NEW.parent_final_reason;
            WHEN 'APPROVED_FOR_PAYMENT' THEN
                v_action := 'PARENT_FINAL_APPROVED';
                v_actor := NEW.parent_final_approved_by;
                v_reason := NEW.parent_final_reason;
            WHEN 'PAID' THEN
                v_action := 'PAYMENT_PROCESSED';
                v_actor := NEW.paid_by;
                v_reason := 'Payment completed with reference: ' || COALESCE(NEW.payment_reference, 'N/A');
            WHEN 'CANCELLED' THEN
                v_action := 'CANCELLED';
                v_actor := COALESCE(NEW.parent_agent_reviewed_by, NEW.admin_reviewed_by, NEW.sub_agent_id);
                v_reason := 'Withdrawal cancelled';
            ELSE
                v_action := 'STATUS_CHANGE';
                v_actor := COALESCE(NEW.parent_agent_reviewed_by, NEW.admin_reviewed_by, NEW.sub_agent_id);
                v_reason := 'Status changed to ' || NEW.status;
        END CASE;
    END IF;
    
    IF v_action IS NOT NULL THEN
        INSERT INTO withdrawal_audit_log (
            withdrawal_request_id, actor_id, action, from_status, to_status, reason, metadata
        ) VALUES (
            COALESCE(NEW.id, OLD.id), v_actor, v_action, v_from_status, v_to_status, v_reason,
            jsonb_build_object('amount', COALESCE(NEW.requested_amount, OLD.requested_amount))
        );
    END IF;
    
    RETURN NEW;
END $$;


ALTER FUNCTION public.audit_withdrawal_workflow() OWNER TO ghhf_owner;

--
-- Name: calculate_direct_agent_collection_incentive(uuid, numeric, date, integer); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.calculate_direct_agent_collection_incentive(p_agent_id uuid, p_collection_amount numeric, p_collection_date date, p_rules_version integer DEFAULT 2) RETURNS TABLE(agent_incentive numeric, foundation_incentive numeric, agent_percent numeric, foundation_percent numeric, rule_applied text)
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_agent RECORD;
    v_rules JSONB;
    v_within_first_month BOOLEAN;
    v_agent_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_agent_amt NUMERIC;
    v_foundation_amt NUMERIC;
BEGIN
    -- Get agent profile with joining date
    SELECT u.id, u.created_at AS agent_joining_date
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_agent_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'NOT_FOUND';
        RETURN;
    END IF;
    
    -- Get active rules
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'RULES_INACTIVE';
        RETURN;
    END IF;
    
    -- Determine if within first 30 days from agent activation
    -- Use collection date (immutable payment timestamp) for rate determination
    v_within_first_month := p_collection_date <= (v_agent.agent_joining_date + INTERVAL '30 days')::DATE;
    
    IF v_within_first_month THEN
        v_agent_pct := COALESCE((v_rules->'ruleE'->>'firstMonthPercent')::NUMERIC, 5);
        v_foundation_pct := COALESCE((v_rules->'ruleE'->>'foundationFirstMonthPercent')::NUMERIC, 95);
    ELSE
        v_agent_pct := COALESCE((v_rules->'ruleE'->>'afterFirstMonthPercent')::NUMERIC, 2.5);
        v_foundation_pct := COALESCE((v_rules->'ruleE'->>'foundationAfterFirstMonthPercent')::NUMERIC, 97.5);
    END IF;
    
    v_agent_amt := (p_collection_amount * v_agent_pct / 100)::NUMERIC(14,2);
    v_foundation_amt := (p_collection_amount * v_foundation_pct / 100)::NUMERIC(14,2);
    
    RETURN QUERY SELECT 
        v_agent_amt, 
        v_foundation_amt, 
        v_agent_pct, 
        v_foundation_pct,
        CASE WHEN v_within_first_month THEN 'RULE_E_FIRST_MONTH' ELSE 'RULE_E_AFTER_FIRST_MONTH' END;
END $$;


ALTER FUNCTION public.calculate_direct_agent_collection_incentive(p_agent_id uuid, p_collection_amount numeric, p_collection_date date, p_rules_version integer) OWNER TO ghhf_owner;

--
-- Name: calculate_direct_member_registration_incentive(uuid, uuid, numeric, integer); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.calculate_direct_member_registration_incentive(p_agent_id uuid, p_member_id uuid, p_registration_amount numeric, p_rules_version integer DEFAULT 2) RETURNS TABLE(agent_incentive numeric, foundation_incentive numeric, agent_percent numeric, foundation_percent numeric, rule_applied text)
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_agent RECORD;
    v_rules JSONB;
    v_within_first_month BOOLEAN;
    v_agent_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_agent_amt NUMERIC;
    v_foundation_amt NUMERIC;
BEGIN
    -- Get agent profile with joining date
    SELECT u.id, u.created_at AS agent_joining_date
    INTO v_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_agent_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'NOT_FOUND';
        RETURN;
    END IF;
    
    -- Get active rules
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 'RULES_INACTIVE';
        RETURN;
    END IF;
    
    -- Determine if within first 30 days from agent activation
    v_within_first_month := CURRENT_DATE <= (v_agent.agent_joining_date + INTERVAL '30 days')::DATE;
    
    IF v_within_first_month THEN
        v_agent_pct := COALESCE((v_rules->'ruleA'->>'firstMonthPercent')::NUMERIC, 10);
        v_foundation_pct := COALESCE((v_rules->'ruleA'->>'foundationFirstMonthPercent')::NUMERIC, 90);
    ELSE
        v_agent_pct := COALESCE((v_rules->'ruleA'->>'afterFirstMonthPercent')::NUMERIC, 5);
        v_foundation_pct := COALESCE((v_rules->'ruleA'->>'foundationAfterFirstMonthPercent')::NUMERIC, 95);
    END IF;
    
    v_agent_amt := (p_registration_amount * v_agent_pct / 100)::NUMERIC(14,2);
    v_foundation_amt := (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2);
    
    RETURN QUERY SELECT 
        v_agent_amt, 
        v_foundation_amt, 
        v_agent_pct, 
        v_foundation_pct,
        CASE WHEN v_within_first_month THEN 'RULE_A_FIRST_MONTH' ELSE 'RULE_A_AFTER_FIRST_MONTH' END;
END $$;


ALTER FUNCTION public.calculate_direct_member_registration_incentive(p_agent_id uuid, p_member_id uuid, p_registration_amount numeric, p_rules_version integer) OWNER TO ghhf_owner;

--
-- Name: calculate_sub_agent_collection_incentive(uuid, uuid, numeric, date, integer); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.calculate_sub_agent_collection_incentive(p_parent_agent_id uuid, p_sub_agent_id uuid, p_collection_amount numeric, p_collection_date date, p_rules_version integer DEFAULT 2) RETURNS TABLE(parent_agent_incentive numeric, sub_agent_incentive numeric, foundation_incentive numeric, parent_percent numeric, sub_percent numeric, foundation_percent numeric, rule_applied text)
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_sub_agent RECORD;
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_within_first_month BOOLEAN;
    v_rule_name TEXT;
BEGIN
    -- Get sub-agent profile with joining date
    SELECT u.id, u.created_at AS sub_agent_joining_date
    INTO v_sub_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_sub_agent_id AND u.role_code = 'SUB_AGENT';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'NOT_FOUND';
        RETURN;
    END IF;
    
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'RULES_INACTIVE';
        RETURN;
    END IF;
    
    -- Parent Agent always gets 1% (additional to sub-agent)
    v_parent_pct := COALESCE((v_rules->'ruleF'->>'parentAgentPercent')::NUMERIC, 1);
    
    -- Determine if within first 30 days from sub-agent activation
    -- Use collection date (immutable payment timestamp) for rate determination
    v_within_first_month := p_collection_date <= (v_sub_agent.sub_agent_joining_date + INTERVAL '30 days')::DATE;
    
    IF v_within_first_month THEN
        v_sub_pct := COALESCE((v_rules->'ruleF'->>'firstMonthPercent')::NUMERIC, 5);
        v_foundation_pct := COALESCE((v_rules->'ruleF'->>'foundationFirstMonthPercent')::NUMERIC, 94);
        v_rule_name := 'RULE_F_FIRST_MONTH';
    ELSE
        v_sub_pct := COALESCE((v_rules->'ruleF'->>'afterFirstMonthPercent')::NUMERIC, 2.5);
        v_foundation_pct := COALESCE((v_rules->'ruleF'->>'foundationAfterFirstMonthPercent')::NUMERIC, 96.5);
        v_rule_name := 'RULE_F_AFTER_FIRST_MONTH';
    END IF;
    
    RETURN QUERY SELECT
        (p_collection_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_collection_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_collection_amount * v_foundation_pct / 100)::NUMERIC(14,2),
        v_parent_pct, v_sub_pct, v_foundation_pct,
        v_rule_name;
END $$;


ALTER FUNCTION public.calculate_sub_agent_collection_incentive(p_parent_agent_id uuid, p_sub_agent_id uuid, p_collection_amount numeric, p_collection_date date, p_rules_version integer) OWNER TO ghhf_owner;

--
-- Name: calculate_sub_agent_member_registration_incentive(uuid, uuid, uuid, numeric, integer); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.calculate_sub_agent_member_registration_incentive(p_parent_agent_id uuid, p_sub_agent_id uuid, p_member_id uuid, p_registration_amount numeric, p_rules_version integer DEFAULT 2) RETURNS TABLE(parent_agent_incentive numeric, sub_agent_incentive numeric, foundation_incentive numeric, parent_percent numeric, sub_percent numeric, foundation_percent numeric, rule_applied text, member_rank integer)
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_sub_agent RECORD;
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
    v_threshold INTEGER;
    v_within_first_month BOOLEAN;
    v_member_count INTEGER;
    v_rule_name TEXT;
BEGIN
    -- Get sub-agent profile with first month tracking
    SELECT 
        u.id,
        u.created_at AS sub_agent_joining_date,
        ap.first_month_end,
        ap.sub_agent_member_count_first_month
    INTO v_sub_agent
    FROM users u
    JOIN agent_profiles ap ON ap.user_id = u.id
    WHERE u.id = p_sub_agent_id AND u.role_code = 'SUB_AGENT';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'NOT_FOUND', 0;
        RETURN;
    END IF;
    
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0, 'RULES_INACTIVE', 0;
        RETURN;
    END IF;
    
    v_parent_pct := COALESCE((v_rules->'ruleC'->>'parentAgentPercent')::NUMERIC, 1);
    v_threshold := COALESCE((v_rules->'ruleC'->>'threshold')::INTEGER, 20);
    
    -- Determine first month boundary (use stored first_month_end or calculate from joining date)
    v_within_first_month := CURRENT_DATE <= COALESCE(v_sub_agent.first_month_end, (v_sub_agent.sub_agent_joining_date + INTERVAL '30 days')::DATE);
    
    -- Get current member count for this sub-agent within first month
    v_member_count := COALESCE(v_sub_agent.sub_agent_member_count_first_month, 0) + 1; -- +1 for current registration
    
    IF v_within_first_month THEN
        IF v_member_count <= v_threshold THEN
            -- Members 1-20: Sub-Agent 9%, Parent 1%, Foundation 90%
            v_sub_pct := COALESCE((v_rules->'ruleC'->>'subAgentPercentFirst20')::NUMERIC, 9);
            v_foundation_pct := COALESCE((v_rules->'ruleC'->>'foundationFirst20Percent')::NUMERIC, 90);
            v_rule_name := 'RULE_C_FIRST_20';
        ELSE
            -- Members 21+: Sub-Agent 4%, Parent 1%, Foundation 95%
            v_sub_pct := COALESCE((v_rules->'ruleC'->>'subAgentPercentAfter20')::NUMERIC, 4);
            v_foundation_pct := COALESCE((v_rules->'ruleC'->>'foundationAfter20Percent')::NUMERIC, 95);
            v_rule_name := 'RULE_C_AFTER_20';
        END IF;
    ELSE
        -- Rule D: After first month - Sub-Agent 4%, Parent 1%, Foundation 95%
        v_sub_pct := COALESCE((v_rules->'ruleD'->>'subAgentPercent')::NUMERIC, 4);
        v_parent_pct := COALESCE((v_rules->'ruleD'->>'parentAgentPercent')::NUMERIC, 1);
        v_foundation_pct := COALESCE((v_rules->'ruleD'->>'foundationPercent')::NUMERIC, 95);
        v_rule_name := 'RULE_D_AFTER_FIRST_MONTH';
    END IF;
    
    RETURN QUERY SELECT
        (p_registration_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2),
        v_parent_pct, v_sub_pct, v_foundation_pct,
        v_rule_name,
        v_member_count;
END $$;


ALTER FUNCTION public.calculate_sub_agent_member_registration_incentive(p_parent_agent_id uuid, p_sub_agent_id uuid, p_member_id uuid, p_registration_amount numeric, p_rules_version integer) OWNER TO ghhf_owner;

--
-- Name: calculate_sub_agent_registration_incentive(uuid, uuid, numeric, integer); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.calculate_sub_agent_registration_incentive(p_parent_agent_id uuid, p_sub_agent_id uuid, p_registration_amount numeric, p_rules_version integer DEFAULT 2) RETURNS TABLE(parent_agent_incentive numeric, sub_agent_incentive numeric, foundation_incentive numeric, parent_percent numeric, sub_percent numeric, foundation_percent numeric)
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_rules JSONB;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_foundation_pct NUMERIC;
BEGIN
    SELECT rules_json INTO v_rules
    FROM incentive_rules
    WHERE version = p_rules_version AND activated_at IS NOT NULL;
    
    IF v_rules IS NULL THEN
        RETURN QUERY SELECT 0, 0, 0, 0, 0, 0;
        RETURN;
    END IF;
    
    v_parent_pct := COALESCE((v_rules->'ruleB'->>'parentAgentPercent')::NUMERIC, 1);
    v_sub_pct := COALESCE((v_rules->'ruleB'->>'subAgentPercent')::NUMERIC, 9);
    v_foundation_pct := COALESCE((v_rules->'ruleB'->>'foundationPercent')::NUMERIC, 90);
    
    RETURN QUERY SELECT
        (p_registration_amount * v_parent_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_sub_pct / 100)::NUMERIC(14,2),
        (p_registration_amount * v_foundation_pct / 100)::NUMERIC(14,2),
        v_parent_pct, v_sub_pct, v_foundation_pct;
END $$;


ALTER FUNCTION public.calculate_sub_agent_registration_incentive(p_parent_agent_id uuid, p_sub_agent_id uuid, p_registration_amount numeric, p_rules_version integer) OWNER TO ghhf_owner;

--
-- Name: classify_payment_for_incentive(uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.classify_payment_for_incentive(p_collection_id uuid) RETURNS TABLE(incentive_classification text, calculation_base_amount numeric, agent_id uuid, sub_agent_id uuid, member_id uuid, collection_date date, is_initial_registration boolean)
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_collection RECORD;
    v_agent_activation DATE;
    v_sub_agent_activation DATE;
    v_is_initial_reg BOOLEAN;
    v_collector_role TEXT;
BEGIN
    SELECT 
        c.id, c.payer_id, c.collector_id, c.amount, c.collected_at::DATE AS collection_date,
        c.category, c.cash_custody_agent_id,
        mp.registered_via_agent_id, mp.registered_via_sub_agent_id,
        mp.initial_registration_amount,
        u.created_at AS member_created_at
    INTO v_collection
    FROM financial_collections c
    LEFT JOIN member_profiles mp ON mp.user_id = c.payer_id
    LEFT JOIN users u ON u.id = c.payer_id
    WHERE c.id = p_collection_id AND c.status = 'APPROVED';
    
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'NO_INCENTIVE', 0::NUMERIC, NULL::UUID, NULL::UUID, NULL::UUID, NULL::DATE, FALSE;
        RETURN;
    END IF;
    
    IF v_collection.collector_id IS NOT NULL THEN
        SELECT u.role_code INTO v_collector_role
        FROM users u WHERE u.id = v_collection.collector_id;
    END IF;
    
    IF v_collection.collector_id IS NOT NULL AND v_collector_role IN ('AGENT', 'SUB_AGENT') THEN
        SELECT u.created_at INTO v_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.collector_id AND u.role_code IN ('AGENT', 'SUB_AGENT');
    END IF;
    
    IF v_collection.registered_via_sub_agent_id IS NOT NULL THEN
        SELECT u.created_at INTO v_sub_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.registered_via_sub_agent_id AND u.role_code = 'SUB_AGENT';
    ELSIF v_collection.cash_custody_agent_id IS NOT NULL THEN
        SELECT u.created_at INTO v_sub_agent_activation
        FROM users u
        JOIN agent_profiles ap ON ap.user_id = u.id
        WHERE u.id = v_collection.cash_custody_agent_id AND u.role_code = 'SUB_AGENT';
    END IF;
    
    v_is_initial_reg := FALSE;
    IF v_collection.payer_id IS NOT NULL AND v_collection.initial_registration_amount IS NOT NULL THEN
        IF v_collection.amount = v_collection.initial_registration_amount THEN
            IF NOT EXISTS (
                SELECT 1 FROM financial_collections fc
                WHERE fc.payer_id = v_collection.payer_id
                AND fc.status = 'APPROVED'
                AND fc.id <> v_collection.id
            ) THEN
                v_is_initial_reg := TRUE;
            END IF;
        END IF;
    END IF;
    
    IF v_is_initial_reg THEN
        RETURN QUERY SELECT 
            'REGISTRATION_INCENTIVE',
            v_collection.amount,
            v_collection.registered_via_agent_id,
            v_collection.registered_via_sub_agent_id,
            v_collection.payer_id,
            v_collection.collection_date,
            TRUE;
    ELSIF v_collection.category IN ('MEMBER_COLLECTION', 'REGULAR_COLLECTION') 
       OR (v_collection.payer_id IS NOT NULL AND v_collection.category = 'DONATION') THEN
        RETURN QUERY SELECT 
            'COLLECTION_INCENTIVE',
            v_collection.amount,
            CASE WHEN v_collector_role = 'AGENT' THEN v_collection.collector_id
                 WHEN v_collector_role = 'SUB_AGENT' THEN 
                     (SELECT ap.parent_agent_id FROM agent_profiles ap WHERE ap.user_id = v_collection.collector_id)
                 ELSE v_collection.registered_via_agent_id END,
            CASE WHEN v_collector_role = 'SUB_AGENT' THEN v_collection.collector_id
                 WHEN v_collector_role = 'AGENT' THEN NULL
                 ELSE COALESCE(v_collection.registered_via_sub_agent_id, 
                              CASE WHEN v_collection.cash_custody_agent_id IS NOT NULL 
                                   AND (SELECT role_code FROM users WHERE id = v_collection.cash_custody_agent_id) = 'SUB_AGENT'
                                   THEN v_collection.cash_custody_agent_id END) END,
            v_collection.payer_id,
            v_collection.collection_date,
            FALSE;
    ELSIF v_collection.payer_id IS NULL THEN
        RETURN QUERY SELECT 
            'NO_INCENTIVE',
            0::NUMERIC,
            NULL::UUID, NULL::UUID, NULL::UUID,
            v_collection.collection_date,
            FALSE;
    ELSE
        RETURN QUERY SELECT 
            'COLLECTION_INCENTIVE',
            v_collection.amount,
            CASE WHEN v_collector_role = 'AGENT' THEN v_collection.collector_id
                 ELSE v_collection.registered_via_agent_id END,
            CASE WHEN v_collector_role = 'SUB_AGENT' THEN v_collection.collector_id
                 ELSE COALESCE(v_collection.registered_via_sub_agent_id, v_collection.cash_custody_agent_id) END,
            v_collection.payer_id,
            v_collection.collection_date,
            FALSE;
    END IF;
END $$;


ALTER FUNCTION public.classify_payment_for_incentive(p_collection_id uuid) OWNER TO ghhf_owner;

--
-- Name: complete_withdrawal(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.complete_withdrawal() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
 IF OLD.status IN ('ADMIN_APPROVED','APPROVED_FOR_PAYMENT') AND NEW.status='PAID' THEN
 IF NEW.requested_amount IS DISTINCT FROM OLD.requested_amount OR NEW.sub_agent_id IS DISTINCT FROM OLD.sub_agent_id OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.paid_by IS NULL OR nullif(trim(NEW.payment_reference),'') IS NULL OR nullif(trim(NEW.payment_evidence),'') IS NULL THEN RAISE EXCEPTION 'Invalid settlement'; END IF;
 UPDATE incentive_wallets SET reserved_withdrawal_amount=reserved_withdrawal_amount-OLD.requested_amount,approved_balance=approved_balance-OLD.requested_amount,total_withdrawn=total_withdrawn+OLD.requested_amount,updated_at=clock_timestamp()
 WHERE user_id=OLD.sub_agent_id AND reserved_withdrawal_amount>=OLD.requested_amount AND approved_balance>=OLD.requested_amount;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reservation missing'; END IF;
 INSERT INTO incentive_ledger(wallet_user_id,entry_type,source_entity_type,source_entity_id,amount,currency,status,calculation_basis,description,created_by)
 VALUES(OLD.sub_agent_id,'WITHDRAWAL_COMPLETION','WITHDRAWAL_REQUEST',OLD.id,OLD.requested_amount,OLD.currency,'COMPLETED',jsonb_build_object('withdrawal_request_id',OLD.id,'payment_reference',NEW.payment_reference),'Manual withdrawal completed',NEW.paid_by);
 END IF;
 RETURN NEW;
END $$;


ALTER FUNCTION public.complete_withdrawal() OWNER TO ghhf_owner;

--
-- Name: fc_activation(uuid, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_activation(who uuid, paid timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_catalog'
    AS $$
    SELECT MIN(at_time) FILTER(WHERE active)
    FROM fc_change
    WHERE uid = who AND at_time <= paid
    HAVING BOOL_AND(audit_id IS NOT NULL) AND (ARRAY_AGG(active ORDER BY SEQ DESC))[1]
$$;


ALTER FUNCTION public.fc_activation(who uuid, paid timestamp with time zone) OWNER TO ghhf_owner;

--
-- Name: fc_allocate_v4(numeric, text, text, interval, bigint, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_allocate_v4(base numeric, kind text, rate_role text, elapsed interval, member_rank bigint, sponsor uuid, collector uuid, parent_id uuid) RETURNS TABLE(recipient uuid, component text, credit numeric, pool_pct numeric)
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE pct numeric; pool numeric; half numeric;
BEGIN
  pct := public.fc_rate(rate_role, kind, elapsed, member_rank);
  IF base IS NULL OR base <= 0 OR base::text IN ('NaN','Infinity') OR round(base,2) <> base
     OR pct IS NULL OR elapsed IS NULL OR elapsed < interval '0'
     OR member_rank IS NULL OR member_rank < 1
     OR sponsor IS NULL OR collector IS NULL
     OR (rate_role = 'SUB_AGENT') <> (parent_id IS NOT NULL)
     OR parent_id = (CASE WHEN kind = 'REGISTRATION' THEN sponsor ELSE collector END)
  THEN RAISE EXCEPTION 'Invalid allocation evidence'; END IF;
  pool := round(base * pct / 100, 2);
  half := trunc(pool / 2, 2);
  IF kind = 'REGISTRATION' OR sponsor = collector THEN
    RETURN QUERY SELECT sponsor,
      CASE WHEN kind = 'REGISTRATION' THEN 'registration' ELSE 'combined' END,
      pool, pct;
  ELSE
    RETURN QUERY VALUES
      (sponsor, 'sponsor'::text, half, pct),
      (collector, 'collector'::text, pool - half, pct);
  END IF;
  IF parent_id IS NOT NULL THEN
    RETURN QUERY SELECT parent_id, 'parent'::text, round(base / 100, 2), 1::numeric;
  END IF;
END $$;


ALTER FUNCTION public.fc_allocate_v4(base numeric, kind text, rate_role text, elapsed interval, member_rank bigint, sponsor uuid, collector uuid, parent_id uuid) OWNER TO ghhf_owner;

--
-- Name: fc_capture(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_capture() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
    IF TG_TABLE_NAME = 'member_profiles' THEN
        INSERT INTO fc_origin(member, sponsor)
        VALUES(NEW.user_id, COALESCE(NEW.registered_via_sub_agent_id, NEW.registered_via_agent_id))
        ON CONFLICT (member) DO NOTHING;
    ELSIF TG_OP = 'INSERT' OR OLD.parent_agent_id IS DISTINCT FROM NEW.parent_agent_id THEN
        INSERT INTO fc_parent(uid, parent)
        SELECT uid, NEW.parent_agent_id FROM fc_identity
        WHERE uid = NEW.user_id AND role_name = 'SUB_AGENT';
    END IF;
    RETURN NEW;
END $$;


ALTER FUNCTION public.fc_capture() OWNER TO ghhf_owner;

--
-- Name: fc_evidence(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_evidence() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
DECLARE
    target uuid;
    owner_id uuid;
    profile record;
    next_rank bigint;
BEGIN
    IF NEW.entity_type IS DISTINCT FROM 'USER'
       OR NEW.action NOT IN ('AGENT_REGISTERED','AGENT_UPDATED','MEMBER_VERIFIED')
       OR NOT EXISTS(SELECT FROM users WHERE id = NEW.actor_id AND active AND role_code = 'ADMIN') THEN
        RETURN NEW;
    END IF;
    target := NEW.entity_id::uuid;
    IF NEW.action <> 'MEMBER_VERIFIED' THEN
        UPDATE fc_change SET audit_id = NEW.id
        WHERE uid = target AND tx = txid_current() AND audit_id IS NULL
          AND (NEW.action = 'AGENT_REGISTERED' OR (NEW.metadata->>'previous_active')::boolean IS DISTINCT FROM active);
        UPDATE fc_parent SET audit_id = NEW.id
        WHERE uid = target AND tx = txid_current() AND audit_id IS NULL;
        RETURN NEW;
    END IF;
    SELECT * INTO profile FROM member_profiles WHERE user_id = target FOR SHARE;
    owner_id := COALESCE(profile.registered_via_sub_agent_id, profile.registered_via_agent_id);
    IF NOT EXISTS(SELECT FROM fc_origin WHERE member = target AND sponsor = owner_id) THEN RETURN NEW; END IF;
    PERFORM 1 FROM fc_identity WHERE uid = owner_id FOR UPDATE;
    IF NOT FOUND THEN RETURN NEW; END IF;
    SELECT COALESCE(MAX(rank_no), 0) + 1 INTO next_rank FROM fc_member WHERE sponsor = owner_id;
    INSERT INTO fc_member(member, sponsor, rank_no, added, audit_id)
    VALUES(target, owner_id, next_rank, clock_timestamp(), NEW.id)
    ON CONFLICT(member) DO NOTHING;
    RETURN NEW;
END $$;


ALTER FUNCTION public.fc_evidence() OWNER TO ghhf_owner;

--
-- Name: fc_freeze(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_freeze() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Only enforce immutability on non-PENDING records (PENDING can still be edited)
    IF OLD.status <> 'PENDING' AND
       (OLD.payer_id, OLD.collector_id, OLD.amount, OLD.currency, OLD.category, OLD.collected_at) IS DISTINCT FROM
       (NEW.payer_id, NEW.collector_id, NEW.amount, NEW.currency, NEW.category, NEW.collected_at) THEN
        RAISE EXCEPTION 'Immutable payment evidence';
    END IF;
    IF NEW.status = 'APPROVED' AND OLD.status <> 'APPROVED' AND
       (OLD.status <> 'VERIFIED' OR OLD.verified_by IS NULL
        OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
        OR NEW.approved_by IS NULL
        OR NEW.approved_by IN (OLD.created_by, OLD.collector_id)
        OR NOT EXISTS (SELECT FROM public.users u WHERE u.id=NEW.approved_by AND u.active AND u.role_code='ADMIN')) THEN
        RAISE EXCEPTION 'Authorized ADMIN collection approval required';
    END IF;
    RETURN NEW;
END $$;


ALTER FUNCTION public.fc_freeze() OWNER TO ghhf_owner;

--
-- Name: fc_rate(text, text, interval, bigint); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_rate(role_name text, kind text, elapsed interval, rank_no bigint) RETURNS numeric
    LANGUAGE sql IMMUTABLE STRICT
    SET search_path TO 'public', 'pg_catalog'
    AS $$
    SELECT CASE
        WHEN elapsed < INTERVAL '0' OR role_name NOT IN ('AGENT','SUB_AGENT') OR rank_no < 1 THEN NULL
        WHEN kind = 'REGISTRATION' AND role_name = 'AGENT' THEN
            CASE WHEN elapsed < INTERVAL '720 hours' THEN 10 ELSE 5 END
        WHEN kind = 'REGISTRATION' THEN
            CASE WHEN elapsed < INTERVAL '720 hours' AND rank_no <= 20 THEN 9 ELSE 4 END
        WHEN kind IN ('REGULAR','DONATION','RENEWAL','RECURRING','DEATH_DONATION','KANYA_DONATION') THEN
            CASE WHEN elapsed < INTERVAL '720 hours' THEN 5 ELSE 2.5 END
    END::numeric
$$;


ALTER FUNCTION public.fc_rate(role_name text, kind text, elapsed interval, rank_no bigint) OWNER TO ghhf_owner;

--
-- Name: fc_state(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.fc_state() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_catalog'
    AS $$
BEGIN
    IF NEW.role_code NOT IN ('AGENT','SUB_AGENT') THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' THEN
        INSERT INTO fc_identity(uid, role_name) VALUES(NEW.id, NEW.role_code)
        ON CONFLICT (uid) DO UPDATE SET role_name = EXCLUDED.role_name;
    ELSIF NEW.active IS NOT DISTINCT FROM OLD.active THEN
        RETURN NEW;
    END IF;
    INSERT INTO fc_change(uid, active)
    SELECT uid, NEW.active FROM fc_identity WHERE uid = NEW.id AND role_name = NEW.role_code;
    RETURN NEW;
END $$;


ALTER FUNCTION public.fc_state() OWNER TO ghhf_owner;

--
-- Name: finance_agent_config_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_agent_config_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM financial_accounts WHERE id=NEW.bank_id AND active AND account_type='BANK') OR NOT EXISTS(SELECT 1 FROM financial_accounts WHERE id=NEW.receivable_id AND active AND account_type='AGENT_RECEIVABLE') THEN RAISE EXCEPTION 'Invalid agent accounting configuration'; END IF; RETURN NEW; END $$;


ALTER FUNCTION public.finance_agent_config_guard() OWNER TO ghhf_owner;

--
-- Name: finance_allocation_commit_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_allocation_commit_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM agent_deposits d JOIN financial_transactions t ON t.deposit_id=d.id JOIN financial_journals j ON j.transaction_id=t.id WHERE d.id=NEW.deposit_id AND d.status='RECONCILED' AND d.reconciled_by=NEW.created_by AND t.status='POSTED' AND j.status='POSTED' AND t.amount=d.amount AND d.amount=(SELECT sum(amount) FROM agent_deposit_allocations WHERE deposit_id=d.id)) THEN RAISE EXCEPTION 'Allocation requires completed matching reconciliation'; END IF;
 RETURN NULL;
END $$;


ALTER FUNCTION public.finance_allocation_commit_guard() OWNER TO ghhf_owner;

--
-- Name: finance_allocation_immutable(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_allocation_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'Deposit allocations are immutable'; END $$;


ALTER FUNCTION public.finance_allocation_immutable() OWNER TO ghhf_owner;

--
-- Name: finance_allocation_insert_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_allocation_insert_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE d agent_deposits%ROWTYPE; c agent_custody_records%ROWTYPE;
BEGIN
 SELECT * INTO STRICT d FROM agent_deposits WHERE id=NEW.deposit_id FOR UPDATE;
 SELECT * INTO STRICT c FROM agent_custody_records WHERE id=NEW.custody_id FOR UPDATE;
 IF d.status <> 'VERIFIED' OR c.status <> 'CONFIRMED' OR d.agent_id<>c.agent_id OR c.declared_by IS NULL OR d.submitted_by IS NULL OR d.verified_by IS NULL OR (NEW.created_by IN (d.submitted_by,d.verified_by) AND NOT public.active_finance_admin(NEW.created_by)) OR NOT qa_finance_actor_ok(NEW.created_by,'finance.reconciliation.verify') OR NOT EXISTS(SELECT 1 FROM users WHERE id=d.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Invalid allocation actor or custody'; END IF;
 IF NEW.amount<=0 OR NEW.amount+(SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE deposit_id=d.id)>d.amount OR NEW.amount+(SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE custody_id=c.id)>c.amount THEN RAISE EXCEPTION 'Allocation exceeds available amount'; END IF;
 RETURN NEW;
END $$;


ALTER FUNCTION public.finance_allocation_insert_guard() OWNER TO ghhf_owner;

--
-- Name: finance_campaign_classification_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_campaign_classification_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.fund_classification IS NULL THEN
      RAISE EXCEPTION 'Campaign classification required' USING ERRCODE='23514';
    END IF;
  ELSIF OLD.fund_classification IS DISTINCT FROM NEW.fund_classification AND
     (OLD.fund_classification IS NOT NULL OR NEW.fund_classification IS NULL OR current_user<>'ghhf_finance_owner') THEN
    RAISE EXCEPTION 'Campaign classification can only be assigned through the legacy classification capability'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION public.finance_campaign_classification_guard() OWNER TO ghhf_owner;

--
-- Name: finance_custody_transition_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_custody_transition_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Custody deletion forbidden'; END IF;
 IF (NEW.id,NEW.agent_id,NEW.collection_id,NEW.amount,NEW.declared_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.agent_id,OLD.collection_id,OLD.amount,OLD.declared_by,OLD.created_at) THEN RAISE EXCEPTION 'Immutable custody identity'; END IF;
 IF OLD.status='DECLARED' AND NEW.status='CONFIRMED' THEN RETURN NEW; END IF;
 IF OLD.status='CONFIRMED' AND NEW.status='RECONCILED' AND (NEW.confirmed_by,NEW.confirmed_at) IS NOT DISTINCT FROM (OLD.confirmed_by,OLD.confirmed_at) AND (SELECT coalesce(sum(amount),0) FROM agent_deposit_allocations WHERE custody_id=OLD.id)=OLD.amount THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Invalid custody transition'; END $$;


ALTER FUNCTION public.finance_custody_transition_guard() OWNER TO ghhf_owner;

--
-- Name: finance_deposit_transition_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_deposit_transition_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Deposit deletion forbidden'; END IF;
 IF (NEW.id,NEW.agent_id,NEW.amount,NEW.payment_method,NEW.reference_number,NEW.submitted_by,NEW.submitted_at,NEW.created_at,NEW.reason) IS DISTINCT FROM (OLD.id,OLD.agent_id,OLD.amount,OLD.payment_method,OLD.reference_number,OLD.submitted_by,OLD.submitted_at,OLD.created_at,OLD.reason) THEN RAISE EXCEPTION 'Immutable deposit identity'; END IF;
 IF OLD.status='SUBMITTED' AND NEW.status='VERIFIED' AND NEW.reconciled_by IS NULL AND NEW.reconciled_at IS NULL AND EXISTS(SELECT 1 FROM agent_deposit_evidence WHERE deposit_id=OLD.id AND evidence_kind=OLD.payment_method) AND (OLD.payment_method<>'CHEQUE' OR (NEW.cheque_cleared_at IS NOT NULL AND EXISTS(SELECT 1 FROM agent_deposit_evidence WHERE deposit_id=OLD.id AND evidence_kind='CHEQUE_CLEARANCE'))) THEN RETURN NEW; END IF;
 IF OLD.status='VERIFIED' AND NEW.status='RECONCILED' AND (NEW.verified_by,NEW.cheque_cleared_at) IS NOT DISTINCT FROM (OLD.verified_by,OLD.cheque_cleared_at) AND EXISTS(SELECT 1 FROM financial_transactions t JOIN financial_journals j ON j.transaction_id=t.id JOIN agent_account_config q ON q.id=1 JOIN financial_accounts b ON b.id=q.bank_id AND b.active AND b.account_type='BANK' JOIN financial_accounts r ON r.id=q.receivable_id AND r.active AND r.account_type='AGENT_RECEIVABLE' WHERE t.deposit_id=NEW.id AND t.status='POSTED' AND j.status='POSTED' AND t.amount=NEW.amount AND t.posting_actor=NEW.reconciled_by AND j.posting_actor=NEW.reconciled_by AND (SELECT count(*) FROM financial_journal_lines WHERE journal_id=j.id)=2 AND EXISTS(SELECT 1 FROM financial_journal_lines WHERE journal_id=j.id AND account_id=q.bank_id AND side='DEBIT' AND amount=NEW.amount) AND EXISTS(SELECT 1 FROM financial_journal_lines WHERE journal_id=j.id AND account_id=q.receivable_id AND side='CREDIT' AND amount=NEW.amount)) AND NOT EXISTS(SELECT 1 FROM agent_deposit_allocations a JOIN agent_custody_records c ON c.id=a.custody_id WHERE a.deposit_id=NEW.id AND c.agent_id<>NEW.agent_id) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Invalid deposit transition or accounting'; END $$;


ALTER FUNCTION public.finance_deposit_transition_guard() OWNER TO ghhf_owner;

--
-- Name: finance_journal_lifecycle_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.finance_journal_lifecycle_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  donation record;
  required_credit text;
  total_credit numeric;
  valid_credit numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'POSTED' THEN
      RAISE EXCEPTION 'Posted financial journals are immutable' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.status <> 'POSTED' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Create the journal in draft before posting' USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'POSTED' THEN
    RETURN NEW;
  END IF;

  SELECT d.campaign_id, c.fund_classification, t.amount INTO donation
  FROM public.financial_transactions t
  JOIN public.financial_donations d ON d.id = t.donation_id
  JOIN public.donation_campaigns c ON c.id = d.campaign_id
  WHERE t.id = NEW.transaction_id AND t.record_type = 'DONATION'
  FOR SHARE OF t, d, c;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  required_credit := CASE donation.fund_classification
    WHEN 'RESTRICTED' THEN '2002'
    WHEN 'UNRESTRICTED' THEN '4003'
  END;
  IF required_credit IS NULL THEN
    RAISE EXCEPTION 'Campaign fund classification is required' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(l.amount), 0),
         COALESCE(sum(l.amount) FILTER (
           WHERE a.active AND a.code = required_credit AND
             a.account_type = CASE required_credit WHEN '2002' THEN 'LIABILITY' ELSE 'DONATION_INCOME' END
         ), 0)
  INTO total_credit, valid_credit
  FROM public.financial_journal_lines l
  JOIN public.financial_accounts a ON a.id = l.account_id
  WHERE l.journal_id = NEW.id AND l.side = 'CREDIT';
  IF total_credit <> donation.amount OR valid_credit <> total_credit THEN
    RAISE EXCEPTION 'Campaign credit does not match approved fund classification' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION public.finance_journal_lifecycle_guard() OWNER TO ghhf_owner;

--
-- Name: financial_guard_posted_journal(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.financial_guard_posted_journal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    debit_total NUMERIC(18,2);
    credit_total NUMERIC(18,2);
BEGIN
    IF NEW.status <> 'POSTED' THEN RETURN NEW; END IF;
    SELECT COALESCE(sum(amount),0) INTO debit_total
    FROM financial_journal_lines WHERE journal_id=NEW.id AND side='DEBIT';
    SELECT COALESCE(sum(amount),0) INTO credit_total
    FROM financial_journal_lines WHERE journal_id=NEW.id AND side='CREDIT';
    IF debit_total <= 0 OR debit_total <> credit_total THEN
        RAISE EXCEPTION 'Posted journals must have positive balanced debit and credit totals';
    END IF;
    IF debit_total <> credit_total THEN
        RAISE EXCEPTION 'Unbalanced financial journal';
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.financial_guard_posted_journal() OWNER TO ghhf_owner;

--
-- Name: get_appointment_letter_placeholders(uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.get_appointment_letter_placeholders(p_agent_user_id uuid) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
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


ALTER FUNCTION public.get_appointment_letter_placeholders(p_agent_user_id uuid) OWNER TO ghhf_owner;

--
-- Name: get_id_card_placeholders(uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.get_id_card_placeholders(p_agent_user_id uuid) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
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


ALTER FUNCTION public.get_id_card_placeholders(p_agent_user_id uuid) OWNER TO ghhf_owner;

--
-- Name: get_parent_agent(uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.get_parent_agent(sub_agent_user_id uuid) RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
    SELECT ap.parent_agent_id
    FROM agent_profiles ap
    WHERE ap.user_id = sub_agent_user_id
$$;


ALTER FUNCTION public.get_parent_agent(sub_agent_user_id uuid) OWNER TO ghhf_owner;

--
-- Name: is_collection_image(text, bytea); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.is_collection_image(mime text, content bytea) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  size integer := octet_length(content);
  offset_at integer := 2;
  marker integer;
  segment_size integer;
  width bigint;
  height bigint;
BEGIN
  IF size NOT BETWEEN 64 AND 5242880 THEN RETURN false; END IF;
  IF mime='image/png' THEN
    IF substring(content FROM 1 FOR 16)<>decode('89504e470d0a1a0a0000000d49484452','hex')
      OR substring(content FROM size-11)<>decode('0000000049454e44ae426082','hex') THEN RETURN false; END IF;
    width := get_byte(content,16)::bigint*16777216+get_byte(content,17)*65536+get_byte(content,18)*256+get_byte(content,19);
    height := get_byte(content,20)::bigint*16777216+get_byte(content,21)*65536+get_byte(content,22)*256+get_byte(content,23);
    RETURN width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
  END IF;
  IF mime<>'image/jpeg' OR substring(content FROM 1 FOR 3)<>decode('ffd8ff','hex')
     OR substring(content FROM size-1)<>decode('ffd9','hex') THEN RETURN false; END IF;
  WHILE offset_at+8<size LOOP
    IF get_byte(content,offset_at)<>255 THEN RETURN false; END IF;
    offset_at:=offset_at+1;
    marker:=get_byte(content,offset_at);
    IF marker=255 THEN offset_at:=offset_at-1; RETURN false; END IF;
    IF marker IN (0,216,217,218) THEN RETURN false; END IF;
    segment_size:=get_byte(content,offset_at+1)*256+get_byte(content,offset_at+2);
    IF segment_size<2 OR offset_at+segment_size>=size THEN RETURN false; END IF;
    IF marker IN (192,193,194,195,197,198,199,201,202,203,205,206,207) THEN
      height:=get_byte(content,offset_at+4)*256+get_byte(content,offset_at+5);
      width:=get_byte(content,offset_at+6)*256+get_byte(content,offset_at+7);
      RETURN segment_size>=8 AND width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
    END IF;
    offset_at:=offset_at+1+segment_size;
  END LOOP;
  RETURN false;
END
$$;


ALTER FUNCTION public.is_collection_image(mime text, content bytea) OWNER TO ghhf_owner;

--
-- Name: prevent_posted_journal_line_mutation(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.prevent_posted_journal_line_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  journal record;
  journal_ids uuid[];
BEGIN
  CASE TG_OP
    WHEN 'INSERT' THEN journal_ids := ARRAY[NEW.journal_id];
    WHEN 'DELETE' THEN journal_ids := ARRAY[OLD.journal_id];
    ELSE journal_ids := ARRAY[OLD.journal_id, NEW.journal_id];
  END CASE;
  FOR journal IN
    SELECT status FROM public.financial_journals
    WHERE id = ANY(journal_ids) ORDER BY id FOR UPDATE
  LOOP
    IF journal.status = 'POSTED' THEN
      RAISE EXCEPTION 'Posted financial journal lines are immutable' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION public.prevent_posted_journal_line_mutation() OWNER TO ghhf_owner;

--
-- Name: prevent_posted_journal_mutation(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.prevent_posted_journal_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF OLD.status='POSTED' AND ROW(NEW.*) IS DISTINCT FROM ROW(OLD.*) THEN
        RAISE EXCEPTION 'Posted financial journals are immutable';
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.prevent_posted_journal_mutation() OWNER TO ghhf_owner;

--
-- Name: prevent_workspace_history_mutation(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.prevent_workspace_history_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'Workspace history is append-only';
END;
$$;


ALTER FUNCTION public.prevent_workspace_history_mutation() OWNER TO ghhf_owner;

--
-- Name: process_incentive_calculation(uuid); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.process_incentive_calculation(p_queue_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_queue RECORD;
    v_parent_agent_id UUID;
    v_calc_result RECORD;
    v_within_first_month BOOLEAN;
    v_parent_pct NUMERIC;
    v_sub_pct NUMERIC;
    v_classification RECORD;
BEGIN
    SELECT * INTO v_queue
    FROM incentive_calculation_queue
    WHERE id = p_queue_id AND status = 'QUEUED'
    FOR UPDATE SKIP LOCKED;
    
    IF NOT FOUND THEN
        RETURN;
    END IF;
    
    UPDATE incentive_calculation_queue
    SET status = 'PROCESSING'
    WHERE id = p_queue_id;
    
    BEGIN
        CASE v_queue.trigger_type
            WHEN 'MEMBER_REGISTRATION' THEN
                SELECT registered_via_agent_id
                INTO v_parent_agent_id
                FROM member_profiles
                WHERE user_id = v_queue.source_user_id;
                
                IF v_queue.calculating_for_user_id IS NOT NULL THEN
                    -- Registered via sub-agent (Rule C/D)
                    SELECT * INTO v_calc_result
                    FROM calculate_sub_agent_member_registration_incentive(
                        v_parent_agent_id,
                        v_queue.calculating_for_user_id,
                        v_queue.source_user_id,
                        v_queue.base_amount,
                        v_queue.rules_version
                    );
                    
                    SELECT (CURRENT_DATE <= COALESCE(ap.first_month_end, (u.created_at + INTERVAL '30 days')::DATE))
                    INTO v_within_first_month
                    FROM users u
                    JOIN agent_profiles ap ON ap.user_id = u.id
                    WHERE u.id = v_queue.calculating_for_user_id;
                    
                    v_parent_pct := CASE WHEN v_queue.base_amount > 0 
                        THEN (v_calc_result.parent_agent_incentive * 100 / v_queue.base_amount) ELSE 0 END;
                    v_sub_pct := CASE WHEN v_queue.base_amount > 0 
                        THEN (v_calc_result.sub_agent_incentive * 100 / v_queue.base_amount) ELSE 0 END;
                    
                    -- Parent agent gets 1% - APPROVED
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_parent_agent_id, 'PARENT_AGENT_NETWORK_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                        jsonb_build_object('rule', v_calc_result.rule_applied, 'parent_percent', v_parent_pct, 'member_rank', v_calc_result.member_rank),
                        'Parent agent 1% from sub-agent member registration',
                        v_queue.source_user_id, v_queue.calculating_for_user_id, v_queue.rules_version, v_parent_agent_id
                    );
                    
                    -- Sub-agent gets their share - APPROVED
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_queue.calculating_for_user_id, 'SUB_AGENT_MEMBER_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                        jsonb_build_object('rule', v_calc_result.rule_applied, 'sub_agent_percent', v_sub_pct, 'member_rank', v_calc_result.member_rank),
                        'Sub-agent incentive from member registration',
                        v_queue.source_user_id, v_queue.calculating_for_user_id, v_queue.rules_version, v_queue.calculating_for_user_id
                    );
                    
                    -- Update sub-agent member count if within first month
                    IF v_within_first_month THEN
                        UPDATE agent_profiles
                        SET sub_agent_member_count_first_month = sub_agent_member_count_first_month + 1,
                            total_sub_agent_member_count = total_sub_agent_member_count + 1
                        WHERE user_id = v_queue.calculating_for_user_id;
                    ELSE
                        UPDATE agent_profiles
                        SET total_sub_agent_member_count = total_sub_agent_member_count + 1
                        WHERE user_id = v_queue.calculating_for_user_id;
                    END IF;
                    
                    UPDATE member_profiles
                    SET registration_incentive_calculated = TRUE,
                        registration_incentive_version = v_queue.rules_version,
                        first_month_boundary = CASE 
                            WHEN v_queue.calculating_for_user_id IS NOT NULL THEN 
                                (SELECT first_month_end FROM agent_profiles WHERE user_id = v_queue.calculating_for_user_id)
                            ELSE 
                                (SELECT u.created_at + INTERVAL '30 days' FROM users u WHERE u.id = v_parent_agent_id)::DATE
                        END
                    WHERE user_id = v_queue.source_user_id;
                    
                ELSIF v_parent_agent_id IS NOT NULL THEN
                    -- Registered directly via agent (Rule A) - APPROVED
                    SELECT * INTO v_calc_result
                    FROM calculate_direct_member_registration_incentive(
                        v_parent_agent_id, v_queue.source_user_id, v_queue.base_amount, v_queue.rules_version
                    );
                    
                    INSERT INTO incentive_ledger (
                        wallet_user_id, entry_type, source_entity_type, source_entity_id,
                        amount, currency, status, calculation_basis, description,
                        related_member_id, calculation_rules_version, created_by
                    ) VALUES (
                        v_parent_agent_id, 'DIRECT_MEMBER_REGISTRATION', 'MEMBER', v_queue.source_user_id,
                        v_calc_result.agent_incentive, 'INR', 'APPROVED',
                        jsonb_build_object('rule', v_calc_result.rule_applied, 'agent_percent', v_calc_result.agent_percent),
                        'Direct member registration incentive',
                        v_queue.source_user_id, v_queue.rules_version, v_parent_agent_id
                    );
                    
                    UPDATE incentive_wallets
                    SET direct_member_earnings = direct_member_earnings + v_calc_result.agent_incentive,
                        approved_balance = approved_balance + v_calc_result.agent_incentive,
                        available_balance = available_balance + v_calc_result.agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_parent_agent_id;
                END IF;
                
            WHEN 'COLLECTION_APPROVAL' THEN
                SELECT * INTO v_classification
                FROM classify_payment_for_incentive(v_queue.source_entity_id);
                
                IF v_classification.incentive_classification = 'NO_INCENTIVE' THEN
                    UPDATE incentive_calculation_queue
                    SET status = 'COMPLETED', processed_at = NOW(), error_message = 'No incentive applicable'
                    WHERE id = p_queue_id;
                    RETURN;
                END IF;
                
                IF v_classification.incentive_classification = 'REGISTRATION_INCENTIVE' THEN
                    IF v_classification.sub_agent_id IS NOT NULL THEN
                        SELECT * INTO v_calc_result
                        FROM calculate_sub_agent_member_registration_incentive(
                            v_classification.agent_id,
                            v_classification.sub_agent_id,
                            v_classification.member_id,
                            v_classification.calculation_base_amount,
                            v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'PARENT_AGENT_NETWORK_REGISTRATION', 'COLLECTION', v_queue.source_entity_id,
                            v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'parent_percent', v_calc_result.parent_percent),
                            'Parent agent 1% from member registration payment (collection)',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.sub_agent_id, 'SUB_AGENT_MEMBER_REGISTRATION', 'COLLECTION', v_queue.source_entity_id,
                            v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'sub_agent_percent', v_calc_result.sub_percent),
                            'Sub-agent incentive from member registration payment (collection)',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.sub_agent_id
                        );
                        
UPDATE incentive_wallets
                    SET direct_member_earnings = direct_member_earnings + v_calc_result.parent_agent_incentive,
                        network_earnings = network_earnings + v_calc_result.parent_agent_incentive,
                        approved_balance = approved_balance + v_calc_result.parent_agent_incentive,
                        available_balance = available_balance + v_calc_result.parent_agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.parent_agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_classification.agent_id;
                    
                    UPDATE incentive_wallets
                    SET network_earnings = network_earnings + v_calc_result.sub_agent_incentive,
                        approved_balance = approved_balance + v_calc_result.sub_agent_incentive,
                        available_balance = available_balance + v_calc_result.sub_agent_incentive,
                        lifetime_earnings = lifetime_earnings + v_calc_result.sub_agent_incentive,
                        updated_at = NOW()
                    WHERE user_id = v_classification.sub_agent_id;
                        
                    ELSIF v_classification.agent_id IS NOT NULL THEN
                        SELECT * INTO v_calc_result
                        FROM calculate_direct_member_registration_incentive(
                            v_classification.agent_id, v_classification.member_id, 
                            v_classification.calculation_base_amount, v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'DIRECT_MEMBER_REGISTRATION', 'COLLECTION', v_queue.source_entity_id,
                            v_calc_result.agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'agent_percent', v_calc_result.agent_percent),
                            'Direct member registration incentive (collection)',
                            v_classification.member_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        UPDATE incentive_wallets
                        SET direct_member_earnings = direct_member_earnings + v_calc_result.agent_incentive,
                            approved_balance = approved_balance + v_calc_result.agent_incentive,
                            available_balance = available_balance + v_calc_result.agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                    END IF;
                    
                ELSIF v_classification.incentive_classification = 'COLLECTION_INCENTIVE' THEN
                    IF v_classification.sub_agent_id IS NOT NULL THEN
                        -- Rule F: Sub-Agent collection - APPROVED
                        SELECT * INTO v_calc_result
                        FROM calculate_sub_agent_collection_incentive(
                            v_classification.agent_id,
                            v_classification.sub_agent_id,
                            v_classification.calculation_base_amount,
                            v_classification.collection_date,
                            v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'PARENT_AGENT_NETWORK_COLLECTION', 'COLLECTION', v_queue.source_entity_id,
                            v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'parent_percent', v_calc_result.parent_percent),
                            'Parent agent 1% from sub-agent collection',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, related_sub_agent_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.sub_agent_id, 'SUB_AGENT_COLLECTION', 'COLLECTION', v_queue.source_entity_id,
                            v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'sub_agent_percent', v_calc_result.sub_percent),
                            'Sub-agent collection incentive',
                            v_classification.member_id, v_classification.sub_agent_id, v_queue.rules_version, v_classification.sub_agent_id
                        );
                        
                        UPDATE incentive_wallets
                        SET network_earnings = network_earnings + v_calc_result.sub_agent_incentive,
                            approved_balance = approved_balance + v_calc_result.sub_agent_incentive,
                            available_balance = available_balance + v_calc_result.sub_agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.sub_agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.sub_agent_id;
                        
                        UPDATE incentive_wallets
                        SET network_earnings = network_earnings + v_calc_result.parent_agent_incentive,
                            approved_balance = approved_balance + v_calc_result.parent_agent_incentive,
                            available_balance = available_balance + v_calc_result.parent_agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.parent_agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                        
                    ELSIF v_classification.agent_id IS NOT NULL THEN
                        -- Rule E: Direct Agent collection - APPROVED
                        SELECT * INTO v_calc_result
                        FROM calculate_direct_agent_collection_incentive(
                            v_classification.agent_id,
                            v_classification.calculation_base_amount,
                            v_classification.collection_date,
                            v_queue.rules_version
                        );
                        
                        INSERT INTO incentive_ledger (
                            wallet_user_id, entry_type, source_entity_type, source_entity_id,
                            amount, currency, status, calculation_basis, description,
                            related_member_id, calculation_rules_version, created_by
                        ) VALUES (
                            v_classification.agent_id, 'DIRECT_AGENT_COLLECTION', 'COLLECTION', v_queue.source_entity_id,
                            v_calc_result.agent_incentive, 'INR', 'APPROVED',
                            jsonb_build_object('rule', v_calc_result.rule_applied, 'agent_percent', v_calc_result.agent_percent),
                            'Direct agent collection incentive',
                            v_classification.member_id, v_queue.rules_version, v_classification.agent_id
                        );
                        
                        UPDATE incentive_wallets
                        SET direct_member_earnings = direct_member_earnings + v_calc_result.agent_incentive,
                            approved_balance = approved_balance + v_calc_result.agent_incentive,
                            available_balance = available_balance + v_calc_result.agent_incentive,
                            lifetime_earnings = lifetime_earnings + v_calc_result.agent_incentive,
                            updated_at = NOW()
                        WHERE user_id = v_classification.agent_id;
                    END IF;
                END IF;
                
                UPDATE financial_collections
                SET incentive_calculated = TRUE,
                    incentive_calculation_version = v_queue.rules_version,
                    incentive_classification = v_classification.incentive_classification
                WHERE id = v_queue.source_entity_id;
                
            WHEN 'SUB_AGENT_REGISTRATION' THEN
                -- Rule B: NOT auto-activated. If manually queued, post as APPROVED.
                SELECT parent_agent_id INTO v_parent_agent_id
                FROM agent_profiles
                WHERE user_id = v_queue.calculating_for_user_id;
                
                SELECT * INTO v_calc_result
                FROM calculate_sub_agent_registration_incentive(
                    v_parent_agent_id,
                    v_queue.calculating_for_user_id,
                    v_queue.base_amount,
                    v_queue.rules_version
                );
                
                INSERT INTO incentive_ledger (
                    wallet_user_id, entry_type, source_entity_type, source_entity_id,
                    amount, currency, status, calculation_basis, description,
                    related_sub_agent_id, calculation_rules_version, created_by
                ) VALUES (
                    v_parent_agent_id, 'SUB_AGENT_REGISTRATION', 'SUB_AGENT', v_queue.calculating_for_user_id,
                    v_calc_result.parent_agent_incentive, 'INR', 'APPROVED',
                    jsonb_build_object('rule', 'B', 'parent_percent', 1),
                    'Parent agent 1% from sub-agent registration',
                    v_queue.calculating_for_user_id, v_queue.rules_version, v_parent_agent_id
                );
                
                INSERT INTO incentive_ledger (
                    wallet_user_id, entry_type, source_entity_type, source_entity_id,
                    amount, currency, status, calculation_basis, description,
                    related_sub_agent_id, calculation_rules_version, created_by
                ) VALUES (
                    v_queue.calculating_for_user_id, 'SUB_AGENT_REGISTRATION', 'SUB_AGENT', v_queue.calculating_for_user_id,
                    v_calc_result.sub_agent_incentive, 'INR', 'APPROVED',
                    jsonb_build_object('rule', 'B', 'sub_agent_percent', 9, 'one_time', true),
                    'Sub-agent initial registration incentive (one-time)',
                    v_queue.calculating_for_user_id, v_queue.rules_version, v_queue.calculating_for_user_id
                );
                
            ELSE
                RAISE EXCEPTION 'Unsupported trigger type: %', v_queue.trigger_type;
        END CASE;
        
        UPDATE incentive_calculation_queue
        SET status = 'COMPLETED', processed_at = NOW()
        WHERE id = p_queue_id;
        
    EXCEPTION WHEN OTHERS THEN
        UPDATE incentive_calculation_queue
        SET status = 'FAILED', error_message = SQLERRM
        WHERE id = p_queue_id;
        RAISE;
    END;
END $$;


ALTER FUNCTION public.process_incentive_calculation(p_queue_id uuid) OWNER TO ghhf_owner;

--
-- Name: protect_collection_payer_photo(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.protect_collection_payer_photo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  parent public.financial_collections%ROWTYPE;
BEGIN
  SELECT * INTO STRICT parent FROM public.financial_collections c
  WHERE c.id=CASE WHEN TG_OP='DELETE' THEN OLD.collection_id ELSE NEW.collection_id END FOR UPDATE;
  IF parent.status<>'PENDING' THEN
    RAISE EXCEPTION 'The photograph used for review is immutable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.payer_id IS DISTINCT FROM parent.payer_id OR NOT EXISTS (
    SELECT FROM public.users u WHERE u.id=NEW.verified_by AND u.active AND u.role_code='ADMIN'
  ) THEN RAISE EXCEPTION 'Collection photograph requires ADMIN verification for the recorded payer'; END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION public.protect_collection_payer_photo() OWNER TO ghhf_owner;

--
-- Name: qa_custody_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.qa_custody_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'DECLARED' OR NEW.declared_by IS NULL OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') OR NOT (qa_finance_actor_ok(NEW.declared_by,'finance.agent_funds.write') OR NEW.declared_by=NEW.agent_id) THEN RAISE EXCEPTION 'Invalid custody declaration'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_collections c JOIN financial_transactions t ON t.collection_id=c.id JOIN financial_journals j ON j.transaction_id=t.id JOIN financial_journal_lines l ON l.journal_id=j.id JOIN agent_account_config q ON q.receivable_id=l.account_id WHERE c.id=NEW.collection_id AND coalesce(c.cash_custody_agent_id,c.collector_id)=NEW.agent_id AND c.status='APPROVED' AND c.payment_method='CASH' AND c.amount=NEW.amount AND t.status='POSTED' AND j.status='POSTED' AND l.side='DEBIT' AND l.amount=c.amount) THEN RAISE EXCEPTION 'Custody requires matching posted agent receivable'; END IF;
 PERFORM 1 FROM financial_collections WHERE id=NEW.collection_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM agent_custody_records WHERE collection_id=NEW.collection_id AND status<>'REJECTED') THEN RAISE EXCEPTION 'Duplicate custody'; END IF;
 ELSIF NEW.status='CONFIRMED' AND OLD.status='DECLARED' THEN
 IF NEW.declared_by IS NULL OR NEW.confirmed_by IS NULL OR (NEW.confirmed_by=NEW.agent_id OR (NEW.confirmed_by=NEW.declared_by AND NOT public.active_finance_admin(NEW.confirmed_by))) OR NOT qa_finance_actor_ok(NEW.confirmed_by,'finance.agent_funds.write') OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.agent_id AND active AND role_code='AGENT') THEN RAISE EXCEPTION 'Independent custody confirmation required'; END IF;
 END IF; RETURN NEW; END $$;


ALTER FUNCTION public.qa_custody_guard() OWNER TO ghhf_owner;

--
-- Name: qa_deposit_guard(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.qa_deposit_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF TG_OP='INSERT' THEN
 IF NEW.status<>'SUBMITTED' OR NOT qa_finance_actor_ok(NEW.submitted_by,'finance.agent_funds.write') THEN RAISE EXCEPTION 'Invalid deposit submitter'; END IF;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
 IF NEW.status='VERIFIED' THEN
 IF OLD.status<>'SUBMITTED' OR NEW.submitted_by IS NULL OR NEW.verified_by IS NULL OR (NEW.verified_by=NEW.submitted_by AND NOT public.active_finance_admin(NEW.verified_by)) OR NOT qa_finance_actor_ok(NEW.verified_by,'finance.reconciliation.verify') THEN RAISE EXCEPTION 'Independent deposit verifier required'; END IF;
 ELSIF NEW.status='RECONCILED' THEN
 IF OLD.status<>'VERIFIED' OR NEW.submitted_by IS NULL OR NEW.verified_by IS NULL OR NEW.reconciled_by IS NULL OR (NEW.reconciled_by IN (NEW.submitted_by,NEW.verified_by) AND NOT public.active_finance_admin(NEW.reconciled_by)) OR NOT qa_finance_actor_ok(NEW.reconciled_by,'finance.reconciliation.verify') THEN RAISE EXCEPTION 'Independent reconciler required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM financial_transactions t JOIN financial_journals j ON j.transaction_id=t.id WHERE t.deposit_id=NEW.id AND t.status='POSTED' AND j.status='POSTED' AND t.amount=NEW.amount) OR (SELECT COALESCE(sum(amount),0) FROM agent_deposit_allocations WHERE deposit_id=NEW.id)<>NEW.amount THEN RAISE EXCEPTION 'Deposit journal or allocations missing'; END IF;
 END IF; END IF; RETURN NEW; END $$;


ALTER FUNCTION public.qa_deposit_guard() OWNER TO ghhf_owner;

--
-- Name: qa_finance_actor_ok(uuid, text); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.qa_finance_actor_ok(a uuid, p text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$ SELECT EXISTS(SELECT 1 FROM users u WHERE u.id=a AND u.active AND (u.role_code='ADMIN' OR (u.role_code IN ('EMPLOYEE','SUB_ADMIN') AND EXISTS(SELECT 1 FROM user_permissions x WHERE x.user_id=u.id AND x.permission_code=p)))) $$;


ALTER FUNCTION public.qa_finance_actor_ok(a uuid, p text) OWNER TO ghhf_owner;

--
-- Name: qa_fixture_visible(text, uuid, boolean); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $_$
  SELECT current_database()<>'ghhf_finance_qa' OR explicitly_include IS TRUE OR NOT EXISTS (
    SELECT FROM public.qa_fixture_provenance f WHERE f.entity=$1 AND f.record_id=$2
  )
$_$;


ALTER FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) OWNER TO ghhf_owner;

--
-- Name: queue_collection_approval_incentive(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.queue_collection_approval_incentive() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_rules_version INTEGER;
    v_base_amount NUMERIC;
    v_idempotency_key TEXT;
    v_collector_role TEXT;
    v_calculating_for UUID;
    v_parent_agent_id UUID;
BEGIN
    -- Only process on status change to APPROVED
    IF TG_OP = 'UPDATE' AND OLD.status = 'VERIFIED' AND NEW.status = 'APPROVED' THEN
        -- Get active rules version
        SELECT MAX(version) INTO v_rules_version 
        FROM incentive_rules 
        WHERE activated_at IS NOT NULL;
        
        IF v_rules_version IS NULL THEN
            RETURN NEW; -- Rules not activated
        END IF;
        
        v_base_amount := NEW.amount;
        v_idempotency_key := 'coll_approval_' || NEW.id || '_v' || v_rules_version;
        
        -- Determine who gets the incentive
        -- For sub-agent collections, the sub-agent gets collection incentive
        -- For direct agent collections, the agent gets collection incentive
        
        SELECT u.role_code INTO v_collector_role
        FROM users u WHERE u.id = NEW.collector_id;
        
        IF v_collector_role = 'SUB_AGENT' THEN
            -- Sub-agent collection: sub-agent gets collection incentive
            v_calculating_for := NEW.collector_id;
        ELSIF v_collector_role = 'AGENT' THEN
            -- Direct agent collection
            v_calculating_for := NEW.collector_id;
        ELSE
            -- Check cash custody agent
            IF NEW.cash_custody_agent_id IS NOT NULL THEN
                SELECT u.role_code INTO v_collector_role
                FROM users u WHERE u.id = NEW.cash_custody_agent_id;
                
                IF v_collector_role = 'SUB_AGENT' THEN
                    v_calculating_for := NEW.cash_custody_agent_id;
                ELSIF v_collector_role = 'AGENT' THEN
                    v_calculating_for := NEW.cash_custody_agent_id;
                END IF;
            END IF;
        END IF;
        
        IF v_calculating_for IS NOT NULL THEN
            INSERT INTO incentive_calculation_queue (
                trigger_type, source_entity_id, source_user_id, calculating_for_user_id, 
                rules_version, base_amount, idempotency_key
            ) VALUES (
                'COLLECTION_APPROVAL', NEW.id, NEW.payer_id, v_calculating_for,
                v_rules_version, v_base_amount, v_idempotency_key
            ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        END IF;
    END IF;
    
    RETURN NEW;
END $$;


ALTER FUNCTION public.queue_collection_approval_incentive() OWNER TO ghhf_owner;

--
-- Name: queue_member_registration_incentive(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.queue_member_registration_incentive() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_agent_id UUID;
    v_sub_agent_id UUID;
    v_rules_version INTEGER;
    v_base_amount NUMERIC;
    v_idempotency_key TEXT;
BEGIN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.registered_via_agent_id IS NOT NULL AND OLD.registered_via_agent_id IS NULL) THEN
        v_agent_id := NEW.registered_via_agent_id;
        v_sub_agent_id := NEW.registered_via_sub_agent_id;
        
        -- Use registration amount if available, otherwise default
        v_base_amount := COALESCE(NEW.registration_amount, 1000);
        
        SELECT MAX(version) INTO v_rules_version FROM incentive_rules WHERE activated_at IS NOT NULL;
        
        IF v_rules_version IS NULL THEN
            RETURN NEW; -- Rules not activated
        END IF;
        
        v_idempotency_key := 'member_reg_' || NEW.user_id || '_v' || v_rules_version;
        
        IF v_sub_agent_id IS NOT NULL THEN
            -- Queue for sub-agent (will also credit parent agent 1%)
            INSERT INTO incentive_calculation_queue (
                trigger_type, source_user_id, calculating_for_user_id, rules_version,
                base_amount, idempotency_key
            ) VALUES (
                'MEMBER_REGISTRATION', NEW.user_id, v_sub_agent_id, v_rules_version,
                v_base_amount, v_idempotency_key
            ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        ELSIF v_agent_id IS NOT NULL THEN
            -- Queue for direct agent
            INSERT INTO incentive_calculation_queue (
                trigger_type, source_user_id, calculating_for_user_id, rules_version,
                base_amount, idempotency_key
            ) VALUES (
                'MEMBER_REGISTRATION', NEW.user_id, v_agent_id, v_rules_version,
                v_base_amount, v_idempotency_key
            ) ON CONFLICT (idempotency_key) DO UPDATE SET status = 'DUPLICATE';
        END IF;
    END IF;
    RETURN NEW;
END $$;


ALTER FUNCTION public.queue_member_registration_incentive() OWNER TO ghhf_owner;

--
-- Name: queue_sub_agent_registration_incentive(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.queue_sub_agent_registration_incentive() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_parent_agent_id UUID;
BEGIN
    IF TG_OP = 'INSERT' AND NEW.parent_agent_id IS NOT NULL THEN
        -- Rule B (one-time Sub-Agent registration incentive) is NOT auto-activated.
        -- It requires explicit owner approval of eligibility and monetary basis.
        -- Do NOT queue SUB_AGENT_REGISTRATION incentives automatically.
        
        -- Initialize first month tracking for new sub-agent (always required)
        UPDATE agent_profiles
        SET first_month_end = (NEW.created_at + INTERVAL '30 days')::DATE,
            sub_agent_member_count_first_month = 0
        WHERE user_id = NEW.user_id;
    END IF;
    RETURN NEW;
END $$;


ALTER FUNCTION public.queue_sub_agent_registration_incentive() OWNER TO ghhf_owner;

--
-- Name: r11_collect(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.r11_collect() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM 'PENDING' OR NEW.created_by IS DISTINCT FROM NEW.collector_id OR
 NOT EXISTS(SELECT FROM ghhf_auth.session_actor(NEW.collector_id,nullif(current_setting('r11.session',true),'')::uuid) a WHERE a.id=NEW.collector_id AND a.role_code IN ('AGENT','SUB_AGENT')) THEN
 RAISE EXCEPTION 'Authenticated collector required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END$$;


ALTER FUNCTION public.r11_collect() OWNER TO ghhf_owner;

--
-- Name: r11_default_read(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.r11_default_read() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$BEGIN
IF NEW.permission_code NOT IN ('finance.transactions.read','finance.collection.read') OR NOT EXISTS (SELECT 1 FROM public.users WHERE id=NEW.granted_by AND active AND role_code='ADMIN') OR NOT EXISTS (SELECT 1 FROM public.users WHERE id=NEW.user_id AND role_code IN ('AGENT','SUB_AGENT')) THEN RAISE EXCEPTION 'Unauthorized default grant';END IF;RETURN NEW;END$$;


ALTER FUNCTION public.r11_default_read() OWNER TO ghhf_owner;

--
-- Name: r11_lock_only(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.r11_lock_only() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$BEGIN RAISE EXCEPTION 'Runtime lock-only access' USING ERRCODE='42501'; END$$;


ALTER FUNCTION public.r11_lock_only() OWNER TO ghhf_owner;

--
-- Name: release_withdrawal_balance(); Type: FUNCTION; Schema: public; Owner: app_role_poster
--

CREATE FUNCTION public.release_withdrawal_balance() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_amount NUMERIC(14,2);
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status IN ('SUBMITTED', 'PARENT_REVIEW', 'ADMIN_REVIEW', 'ADMIN_APPROVED') 
       AND NEW.status IN ('ADMIN_REJECTED', 'PARENT_FINAL_REJECTED', 'CANCELLED') THEN
        v_amount := OLD.requested_amount;
        
        UPDATE incentive_wallets
        SET reserved_withdrawal_amount = reserved_withdrawal_amount - v_amount,
            available_balance = available_balance + v_amount,
            updated_at = NOW()
        WHERE user_id = NEW.sub_agent_id;
        
        -- Create ledger entry for release
        INSERT INTO incentive_ledger (
            wallet_user_id, entry_type, source_entity_type, source_entity_id,
            amount, currency, status, calculation_basis, description, created_by
        ) VALUES (
            NEW.sub_agent_id, 'WITHDRAWAL_RELEASE', 'WITHDRAWAL_REQUEST', NEW.id,
            v_amount, NEW.currency, 'RELEASED',
            jsonb_build_object('withdrawal_request_id', NEW.id, 'rejection_reason', NEW.admin_review_reason),
            'Withdrawal reservation released due to rejection', NEW.admin_reviewed_by
        );
    END IF;
    RETURN NEW;
END $$;


ALTER FUNCTION public.release_withdrawal_balance() OWNER TO app_role_poster;

--
-- Name: require_collection_payer_photo(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.require_collection_payer_photo() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  IF NEW.status IN ('VERIFIED','APPROVED')
     AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
     AND NOT EXISTS (
       SELECT FROM public.collection_payer_photos p
       WHERE p.collection_id=NEW.id AND p.payer_id IS NOT DISTINCT FROM NEW.payer_id
     ) THEN
    RAISE EXCEPTION 'An actual verified payer photograph is required' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END
$$;


ALTER FUNCTION public.require_collection_payer_photo() OWNER TO ghhf_owner;

--
-- Name: reserve_withdrawal_balance(); Type: FUNCTION; Schema: public; Owner: app_role_poster
--

CREATE FUNCTION public.reserve_withdrawal_balance() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.status = 'SUBMITTED' THEN
        UPDATE incentive_wallets
        SET reserved_withdrawal_amount = reserved_withdrawal_amount + NEW.requested_amount,
            available_balance = available_balance - NEW.requested_amount,
            updated_at = NOW()
        WHERE user_id = NEW.sub_agent_id;
        
        -- Create ledger entry for reservation
        INSERT INTO incentive_ledger (
            wallet_user_id, entry_type, source_entity_type, source_entity_id,
            amount, currency, status, calculation_basis, description, created_by
        ) VALUES (
            NEW.sub_agent_id, 'WITHDRAWAL_RESERVATION', 'WITHDRAWAL_REQUEST', NEW.id,
            NEW.requested_amount, NEW.currency, 'RESERVED',
            jsonb_build_object('withdrawal_request_id', NEW.id),
            'Balance reserved for withdrawal request', NEW.sub_agent_id
        );
    END IF;
    RETURN NEW;
END $$;


ALTER FUNCTION public.reserve_withdrawal_balance() OWNER TO app_role_poster;

--
-- Name: sync_financial_reference_registry(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.sync_financial_reference_registry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE ns text; ref text; meth text;
BEGIN
 ns := CASE WHEN TG_TABLE_NAME='agent_deposits' THEN 'agent-deposit' ELSE 'financial-payment' END;
 IF TG_OP='DELETE' THEN
   DELETE FROM financial_reference_registry WHERE source_table=TG_TABLE_NAME AND source_id=OLD.id;
   RETURN OLD;
 END IF;
 ref := upper(btrim(CASE WHEN ns='agent-deposit' THEN to_jsonb(NEW)->>'reference_number' ELSE to_jsonb(NEW)->>'payment_reference' END));
 meth := upper(NEW.payment_method);
 IF TG_OP='UPDATE' THEN
   IF NEW.id<>OLD.id THEN RAISE EXCEPTION 'Financial identity cannot change'; END IF;
   DELETE FROM financial_reference_registry WHERE source_table=TG_TABLE_NAME AND source_id=OLD.id AND (method IS DISTINCT FROM meth OR reference IS DISTINCT FROM ref);
 END IF;
 IF nullif(ref,'') IS NOT NULL THEN
   INSERT INTO financial_reference_registry VALUES(ns,meth,ref,TG_TABLE_NAME,NEW.id)
   ON CONFLICT(source_table,source_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;


ALTER FUNCTION public.sync_financial_reference_registry() OWNER TO ghhf_owner;

--
-- Name: validate_withdrawal_amount(uuid, numeric); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.validate_withdrawal_amount(p_sub_agent_id uuid, p_amount numeric) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT iw.available_balance >= p_amount
    FROM incentive_wallets iw
    WHERE iw.user_id = p_sub_agent_id
$$;


ALTER FUNCTION public.validate_withdrawal_amount(p_sub_agent_id uuid, p_amount numeric) OWNER TO ghhf_owner;

--
-- Name: validate_yojana_allocation(); Type: FUNCTION; Schema: public; Owner: ghhf_owner
--

CREATE FUNCTION public.validate_yojana_allocation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    transaction_amount NUMERIC(18,2);
    posted BOOLEAN;
    allocated_amount NUMERIC(18,2);
    donation_approved BOOLEAN;
BEGIN
    SELECT t.amount, t.record_type='DONATION' AND t.status='POSTED' AND EXISTS(
        SELECT 1 FROM financial_journals j
        WHERE j.transaction_id=t.id AND j.status='POSTED'
    )
    INTO transaction_amount,posted
    FROM financial_transactions t
    WHERE t.id=NEW.financial_transaction_id
    FOR UPDATE;
    SELECT d.status='APPROVED' INTO donation_approved
    FROM financial_transactions t
    JOIN financial_donations d ON d.id=t.donation_id
    WHERE t.id=NEW.financial_transaction_id;
    IF transaction_amount IS NULL OR NOT posted OR donation_approved IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Only posted donation transactions may be allocated';
    END IF;
    SELECT COALESCE(sum(a.amount),0) INTO allocated_amount
    FROM yojana_allocations a
    WHERE a.financial_transaction_id=NEW.financial_transaction_id
      AND (TG_OP='INSERT' OR a.id<>NEW.id);
    IF allocated_amount+NEW.amount>transaction_amount THEN
        RAISE EXCEPTION 'Allocation exceeds the posted donation amount';
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION public.validate_yojana_allocation() OWNER TO ghhf_owner;

--
-- Name: accounts; Type: TABLE; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE TABLE ghhf_withdraw.accounts (
    singleton boolean DEFAULT true NOT NULL,
    payable uuid NOT NULL,
    bank uuid NOT NULL,
    CONSTRAINT accounts_check CHECK ((payable <> bank)),
    CONSTRAINT accounts_singleton_check CHECK (singleton)
);


ALTER TABLE ghhf_withdraw.accounts OWNER TO ghhf_finance_owner;

--
-- Name: audit; Type: TABLE; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE TABLE ghhf_withdraw.audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request uuid NOT NULL,
    actor uuid NOT NULL,
    action text NOT NULL,
    metadata jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


ALTER TABLE ghhf_withdraw.audit OWNER TO ghhf_finance_owner;

--
-- Name: bank_revisions; Type: TABLE; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE TABLE ghhf_withdraw.bank_revisions (
    request uuid NOT NULL,
    revision integer NOT NULL,
    actor uuid NOT NULL,
    details jsonb NOT NULL,
    action text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


ALTER TABLE ghhf_withdraw.bank_revisions OWNER TO ghhf_finance_owner;

--
-- Name: journal_lines; Type: TABLE; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE TABLE ghhf_withdraw.journal_lines (
    journal uuid NOT NULL,
    side text NOT NULL,
    account uuid NOT NULL,
    amount numeric(14,2) NOT NULL,
    CONSTRAINT journal_lines_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT journal_lines_side_check CHECK ((side = ANY (ARRAY['DEBIT'::text, 'CREDIT'::text])))
);


ALTER TABLE ghhf_withdraw.journal_lines OWNER TO ghhf_finance_owner;

--
-- Name: journals; Type: TABLE; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE TABLE ghhf_withdraw.journals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    withdrawal uuid NOT NULL,
    amount numeric(14,2) NOT NULL,
    debit_account uuid NOT NULL,
    credit_account uuid NOT NULL,
    actor uuid NOT NULL,
    evidence text NOT NULL,
    reference text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT journals_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT journals_check CHECK ((debit_account <> credit_account)),
    CONSTRAINT journals_evidence_check CHECK ((length(TRIM(BOTH FROM evidence)) > 0))
);


ALTER TABLE ghhf_withdraw.journals OWNER TO ghhf_finance_owner;

--
-- Name: requests; Type: TABLE; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

CREATE TABLE ghhf_withdraw.requests (
    actor uuid NOT NULL,
    key uuid NOT NULL,
    payload jsonb NOT NULL,
    request uuid
);


ALTER TABLE ghhf_withdraw.requests OWNER TO ghhf_finance_owner;

--
-- Name: agent_account_config; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_account_config (
    id integer NOT NULL,
    bank_id uuid NOT NULL,
    receivable_id uuid NOT NULL,
    CONSTRAINT agent_account_config_check CHECK ((bank_id <> receivable_id)),
    CONSTRAINT agent_account_config_id_check CHECK ((id = 1))
);


ALTER TABLE public.agent_account_config OWNER TO ghhf_owner;

--
-- Name: agent_bank_details; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_bank_details (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_user_id uuid NOT NULL,
    bank_name text,
    branch text,
    account_holder text,
    account_number text,
    ifsc_code text,
    verified boolean DEFAULT false NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.agent_bank_details OWNER TO ghhf_owner;

--
-- Name: agent_collection_photo_intake; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_collection_photo_intake (
    collection_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    sha256 text NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT agent_collection_photo_intake_check CHECK (public.is_collection_image(mime_type, file_data)),
    CONSTRAINT agent_collection_photo_intake_check1 CHECK ((sha256 = encode(public.digest(file_data, 'sha256'::text), 'hex'::text)))
);


ALTER TABLE public.agent_collection_photo_intake OWNER TO ghhf_owner;

--
-- Name: agent_custody_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_custody_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_id uuid NOT NULL,
    collection_id uuid,
    amount numeric(18,2) NOT NULL,
    status text DEFAULT 'DECLARED'::text NOT NULL,
    confirmed_by uuid,
    confirmed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    declared_by uuid,
    CONSTRAINT agent_custody_records_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT agent_custody_records_status_check CHECK ((status = ANY (ARRAY['DECLARED'::text, 'CONFIRMED'::text, 'DEPOSITED'::text, 'RECONCILED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.agent_custody_records OWNER TO ghhf_owner;

--
-- Name: agent_levels; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_levels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    rank integer NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_levels_rank_check CHECK (((rank >= 1) AND (rank <= 9999)))
);


ALTER TABLE public.agent_levels OWNER TO ghhf_owner;

--
-- Name: areas; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.areas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    area_type text NOT NULL,
    parent_id uuid,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT areas_area_type_check CHECK ((area_type = ANY (ARRAY['STATE'::text, 'DISTRICT'::text, 'BLOCK'::text, 'CITY'::text, 'VILLAGE'::text, 'OTHER'::text]))),
    CONSTRAINT areas_check CHECK ((parent_id IS DISTINCT FROM id))
);


ALTER TABLE public.areas OWNER TO ghhf_owner;

--
-- Name: agent_dashboard_summary; Type: VIEW; Schema: public; Owner: ghhf_owner
--

CREATE VIEW public.agent_dashboard_summary AS
 WITH agent_data AS (
         SELECT u.id AS agent_id,
            u.full_name AS agent_name,
            u.email AS agent_email,
            ap.agent_number,
            ap.parent_agent_id,
            ap.area_id,
            ap.level_id,
            ap.created_at AS joining_date,
            u.active AS account_active,
            al.code AS agent_level_code,
            al.name AS agent_level_name,
            a.name AS area_name,
            a.area_type,
            a.parent_id AS area_parent_id
           FROM (((public.users u
             JOIN public.agent_profiles ap ON ((ap.user_id = u.id)))
             LEFT JOIN public.agent_levels al ON ((al.id = ap.level_id)))
             LEFT JOIN public.areas a ON ((a.id = ap.area_id)))
          WHERE ((u.role_code)::text = ANY ((ARRAY['AGENT'::character varying, 'SUB_AGENT'::character varying])::text[]))
        ), direct_members AS (
         SELECT mp.registered_via_agent_id AS agent_id,
            count(*) AS direct_member_count,
            count(*) FILTER (WHERE mp.incentive_calculated) AS direct_member_incentive_calculated
           FROM public.member_profiles mp
          WHERE (mp.registered_via_agent_id IS NOT NULL)
          GROUP BY mp.registered_via_agent_id
        ), indirect_members AS (
         SELECT ap.parent_agent_id AS agent_id,
            count(DISTINCT mp.user_id) AS indirect_member_count
           FROM ((public.member_profiles mp
             JOIN public.agent_profiles sap ON ((sap.user_id = mp.registered_via_agent_id)))
             JOIN public.agent_profiles ap ON ((ap.user_id = sap.parent_agent_id)))
          WHERE ((mp.registered_via_agent_id IS NOT NULL) AND (sap.parent_agent_id IS NOT NULL))
          GROUP BY ap.parent_agent_id
        ), sub_agents AS (
         SELECT ap.parent_agent_id AS agent_id,
            count(*) AS total_sub_agents,
            count(*) FILTER (WHERE u.active) AS active_sub_agents
           FROM (public.agent_profiles ap
             JOIN public.users u ON ((u.id = ap.user_id)))
          WHERE (ap.parent_agent_id IS NOT NULL)
          GROUP BY ap.parent_agent_id
        ), agent_collections AS (
         SELECT COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id) AS agent_id,
            count(*) AS total_collections,
            count(*) FILTER (WHERE ((c.status)::text = 'PENDING'::text)) AS pending_collections,
            count(*) FILTER (WHERE ((c.status)::text = 'VERIFIED'::text)) AS verified_collections,
            count(*) FILTER (WHERE ((c.status)::text = 'APPROVED'::text)) AS approved_collections,
            count(*) FILTER (WHERE ((c.status)::text = 'REJECTED'::text)) AS rejected_collections,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = ANY ((ARRAY['VERIFIED'::character varying, 'APPROVED'::character varying])::text[]))), (0)::numeric) AS total_collection_amount,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'PENDING'::text)), (0)::numeric) AS pending_collection_amount,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'APPROVED'::text)), (0)::numeric) AS approved_collection_amount,
            COALESCE(sum(c.amount) FILTER (WHERE ((c.status)::text = 'REJECTED'::text)), (0)::numeric) AS rejected_collection_amount
           FROM (public.financial_collections c
             LEFT JOIN public.agent_profiles ap ON ((ap.user_id = c.collector_id)))
          WHERE (((c.status)::text <> 'CANCELLED'::text) AND ((c.collector_id IN ( SELECT users.id
                   FROM public.users
                  WHERE ((users.role_code)::text = ANY ((ARRAY['AGENT'::character varying, 'SUB_AGENT'::character varying])::text[])))) OR (COALESCE(c.cash_custody_agent_id, ap.parent_agent_id) IS NOT NULL)))
          GROUP BY COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id)
        ), agent_donations AS (
         SELECT COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id) AS agent_id,
            COALESCE(sum(c.amount) FILTER (WHERE (((c.category)::text = 'DEATH_DONATION'::text) AND ((c.status)::text = 'APPROVED'::text))), (0)::numeric) AS total_death_donation,
            COALESCE(sum(c.amount) FILTER (WHERE (((c.category)::text = 'KANYA_DONATION'::text) AND ((c.status)::text = 'APPROVED'::text))), (0)::numeric) AS total_kanya_donation
           FROM (public.financial_collections c
             LEFT JOIN public.agent_profiles ap ON ((ap.user_id = c.collector_id)))
          WHERE (((c.status)::text = 'APPROVED'::text) AND ((c.category)::text = ANY ((ARRAY['DEATH_DONATION'::character varying, 'KANYA_DONATION'::character varying])::text[])) AND ((c.collector_id IN ( SELECT users.id
                   FROM public.users
                  WHERE ((users.role_code)::text = ANY ((ARRAY['AGENT'::character varying, 'SUB_AGENT'::character varying])::text[])))) OR (COALESCE(c.cash_custody_agent_id, ap.parent_agent_id) IS NOT NULL)))
          GROUP BY COALESCE(c.cash_custody_agent_id, ap.parent_agent_id, c.collector_id)
        ), wallet_data AS (
         SELECT iw.user_id AS agent_id,
            iw.lifetime_earnings,
            iw.direct_member_earnings,
            iw.network_earnings,
            iw.pending_balance,
            iw.approved_balance,
            iw.available_balance,
            iw.reserved_withdrawal_amount,
            iw.total_withdrawn,
            COALESCE(sum(il.amount) FILTER (WHERE ((il.entry_type = 'DIRECT_MEMBER_REGISTRATION'::text) AND (il.status = 'APPROVED'::text))), (0)::numeric) AS registration_direct_member_earnings,
            COALESCE(sum(il.amount) FILTER (WHERE ((il.entry_type = ANY (ARRAY['SUB_AGENT_MEMBER_REGISTRATION'::text, 'PARENT_AGENT_NETWORK_REGISTRATION'::text])) AND (il.status = 'APPROVED'::text))), (0)::numeric) AS registration_network_earnings,
            COALESCE(sum(il.amount) FILTER (WHERE ((il.entry_type = 'SUB_AGENT_REGISTRATION'::text) AND (il.source_entity_type = 'SUB_AGENT'::text) AND (il.wallet_user_id = iw.user_id) AND (il.status = 'APPROVED'::text))), (0)::numeric) AS registration_sub_agent_registration_earnings,
            COALESCE(sum(il.amount) FILTER (WHERE ((il.entry_type = 'DIRECT_AGENT_COLLECTION'::text) AND (il.status = 'APPROVED'::text))), (0)::numeric) AS collection_direct_agent_earnings,
            COALESCE(sum(il.amount) FILTER (WHERE ((il.entry_type = 'SUB_AGENT_COLLECTION'::text) AND (il.status = 'APPROVED'::text))), (0)::numeric) AS collection_sub_agent_earnings,
            COALESCE(sum(il.amount) FILTER (WHERE ((il.entry_type = 'PARENT_AGENT_NETWORK_COLLECTION'::text) AND (il.status = 'APPROVED'::text))), (0)::numeric) AS collection_parent_agent_earnings
           FROM (public.incentive_wallets iw
             LEFT JOIN public.incentive_ledger il ON ((il.wallet_user_id = iw.user_id)))
          GROUP BY iw.user_id, iw.lifetime_earnings, iw.direct_member_earnings, iw.network_earnings, iw.pending_balance, iw.approved_balance, iw.available_balance, iw.reserved_withdrawal_amount, iw.total_withdrawn
        ), pending_incentive_requests AS (
         SELECT wr.parent_agent_id AS agent_id,
            count(*) AS pending_requests
           FROM public.withdrawal_requests wr
          WHERE (wr.status = ANY (ARRAY['SUBMITTED'::text, 'PARENT_REVIEW'::text, 'ADMIN_REVIEW'::text, 'ADMIN_APPROVED'::text, 'PARENT_FINAL_APPROVAL'::text]))
          GROUP BY wr.parent_agent_id
        )
 SELECT ad.agent_id,
    ad.agent_name,
    ad.agent_email,
    ad.agent_number,
    ad.joining_date,
    ad.account_active,
    ad.agent_level_code,
    ad.agent_level_name,
    ad.area_name,
    ad.area_type,
    (COALESCE(dm.direct_member_count, (0)::bigint) + COALESCE(im.indirect_member_count, (0)::bigint)) AS total_team,
    COALESCE(dm.direct_member_count, (0)::bigint) AS fixed_team,
    COALESCE(im.indirect_member_count, (0)::bigint) AS regular_team,
    COALESCE(sa.total_sub_agents, (0)::bigint) AS total_sub_agents,
    COALESCE(sa.active_sub_agents, (0)::bigint) AS active_sub_agents,
    COALESCE(dm.direct_member_count, (0)::bigint) AS direct_members,
    COALESCE(im.indirect_member_count, (0)::bigint) AS indirect_members,
    COALESCE(ac.total_collection_amount, (0)::numeric) AS total_fund,
    COALESCE(ac.total_collections, (0)::bigint) AS total_collection,
    COALESCE(ac.pending_collections, (0)::bigint) AS pending_collection,
    COALESCE(ac.approved_collections, (0)::bigint) AS approved_collection,
    COALESCE(ac.rejected_collections, (0)::bigint) AS rejected_collection,
    COALESCE(adn.total_death_donation, (0)::numeric) AS total_death_donation,
    COALESCE(adn.total_kanya_donation, (0)::numeric) AS total_kanya_donation,
    COALESCE(wd.lifetime_earnings, (0)::numeric) AS total_incentive_earned,
    COALESCE(wd.direct_member_earnings, (0)::numeric) AS direct_member_incentives,
    COALESCE(wd.network_earnings, (0)::numeric) AS network_incentives,
    COALESCE(wd.pending_balance, (0)::numeric) AS pending_incentive_balance,
    COALESCE(wd.approved_balance, (0)::numeric) AS approved_incentive_balance,
    COALESCE(wd.available_balance, (0)::numeric) AS available_incentive_balance,
    COALESCE(wd.reserved_withdrawal_amount, (0)::numeric) AS reserved_withdrawal_amount,
    COALESCE(wd.total_withdrawn, (0)::numeric) AS total_withdrawn,
    COALESCE(wd.registration_direct_member_earnings, (0)::numeric) AS registration_direct_member_earnings,
    COALESCE(wd.registration_network_earnings, (0)::numeric) AS registration_network_earnings,
    COALESCE(wd.registration_sub_agent_registration_earnings, (0)::numeric) AS registration_sub_agent_registration_earnings,
    COALESCE(wd.collection_direct_agent_earnings, (0)::numeric) AS collection_direct_agent_earnings,
    COALESCE(wd.collection_sub_agent_earnings, (0)::numeric) AS collection_sub_agent_earnings,
    COALESCE(wd.collection_parent_agent_earnings, (0)::numeric) AS collection_parent_agent_earnings,
    COALESCE(wd.network_earnings, (0)::numeric) AS parent_agent_network_incentive,
    COALESCE(pir.pending_requests, (0)::bigint) AS pending_incentive_approval_requests
   FROM (((((((agent_data ad
     LEFT JOIN direct_members dm ON ((dm.agent_id = ad.agent_id)))
     LEFT JOIN indirect_members im ON ((im.agent_id = ad.agent_id)))
     LEFT JOIN sub_agents sa ON ((sa.agent_id = ad.agent_id)))
     LEFT JOIN agent_collections ac ON ((ac.agent_id = ad.agent_id)))
     LEFT JOIN agent_donations adn ON ((adn.agent_id = ad.agent_id)))
     LEFT JOIN wallet_data wd ON ((wd.agent_id = ad.agent_id)))
     LEFT JOIN pending_incentive_requests pir ON ((pir.agent_id = ad.agent_id)));


ALTER VIEW public.agent_dashboard_summary OWNER TO ghhf_owner;

--
-- Name: agent_deposit_allocations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_deposit_allocations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deposit_id uuid NOT NULL,
    custody_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_deposit_allocations_amount_check CHECK ((amount > (0)::numeric))
);


ALTER TABLE public.agent_deposit_allocations OWNER TO ghhf_owner;

--
-- Name: agent_deposit_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_deposit_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deposit_id uuid NOT NULL,
    evidence_kind text NOT NULL,
    original_name character varying(255) NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    sha256 character(64) NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_deposit_evidence_evidence_kind_check CHECK ((evidence_kind = ANY (ARRAY['CASH'::text, 'BANK_TRANSFER'::text, 'CHEQUE'::text, 'UPI_RECORDED'::text, 'CHEQUE_CLEARANCE'::text]))),
    CONSTRAINT agent_deposit_evidence_file_data_check CHECK (((octet_length(file_data) >= 1) AND (octet_length(file_data) <= 5242880))),
    CONSTRAINT agent_deposit_evidence_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text]))),
    CONSTRAINT agent_deposit_evidence_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))
);


ALTER TABLE public.agent_deposit_evidence OWNER TO ghhf_owner;

--
-- Name: agent_deposits; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_deposits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL,
    payment_method text NOT NULL,
    reference_number text,
    status text DEFAULT 'SUBMITTED'::text NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    verified_by uuid,
    reconciled_at timestamp with time zone,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    cheque_cleared_at timestamp with time zone,
    submitted_by uuid,
    reconciled_by uuid,
    CONSTRAINT agent_deposits_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT agent_deposits_status_check CHECK ((status = ANY (ARRAY['SUBMITTED'::text, 'VERIFIED'::text, 'RECONCILED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.agent_deposits OWNER TO ghhf_owner;

--
-- Name: agent_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_user_id uuid NOT NULL,
    document_type text NOT NULL,
    template_id uuid NOT NULL,
    template_version integer NOT NULL,
    generated_html text NOT NULL,
    generated_pdf bytea,
    pdf_sha256 character(64),
    status text DEFAULT 'GENERATED'::text NOT NULL,
    valid_from date,
    valid_to date,
    issued_by uuid,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_by uuid,
    revoked_at timestamp with time zone,
    revoke_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_documents_document_type_check CHECK ((document_type = ANY (ARRAY['ID_CARD'::text, 'APPOINTMENT_LETTER'::text]))),
    CONSTRAINT agent_documents_status_check CHECK ((status = ANY (ARRAY['GENERATED'::text, 'APPROVED'::text, 'REVOKED'::text, 'EXPIRED'::text])))
);


ALTER TABLE public.agent_documents OWNER TO ghhf_owner;

--
-- Name: agent_fund_accounts; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_fund_accounts (
    agent_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.agent_fund_accounts OWNER TO ghhf_owner;

--
-- Name: agent_fund_reconciliations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_fund_reconciliations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_id uuid NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    statement_balance numeric(14,2) NOT NULL,
    ledger_balance numeric(14,2) NOT NULL,
    variance numeric(14,2) NOT NULL,
    status character varying(12) NOT NULL,
    notes text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT agent_fund_reconciliations_check CHECK ((period_end >= period_start)),
    CONSTRAINT agent_fund_reconciliations_check1 CHECK ((variance = (statement_balance - ledger_balance))),
    CONSTRAINT agent_fund_reconciliations_check2 CHECK ((((status)::text = 'MATCHED'::text) = (variance = (0)::numeric))),
    CONSTRAINT agent_fund_reconciliations_status_check CHECK (((status)::text = ANY ((ARRAY['MATCHED'::character varying, 'VARIANCE'::character varying])::text[])))
);


ALTER TABLE public.agent_fund_reconciliations OWNER TO ghhf_owner;

--
-- Name: agent_level_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.agent_level_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    agent_id uuid NOT NULL,
    old_level_id uuid,
    new_level_id uuid,
    changed_by uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.agent_level_history OWNER TO ghhf_owner;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.audit_logs (
    id bigint NOT NULL,
    actor_id uuid,
    action character varying(120) NOT NULL,
    entity_type character varying(100),
    entity_id text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.audit_logs OWNER TO ghhf_owner;

--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.audit_logs_id_seq OWNER TO ghhf_owner;

--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: ghhf_owner
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: benefit_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.benefit_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    claim_id uuid,
    scheme_id uuid,
    beneficiary_id uuid,
    uploaded_by uuid NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT benefit_evidence_check CHECK ((((claim_id IS NOT NULL) AND (scheme_id IS NULL) AND (beneficiary_id IS NULL)) OR ((claim_id IS NULL) AND (scheme_id IS NOT NULL) AND (beneficiary_id IS NOT NULL)))),
    CONSTRAINT benefit_evidence_file_data_check CHECK (((octet_length(file_data) >= 1) AND (octet_length(file_data) <= 5242880))),
    CONSTRAINT benefit_evidence_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text, 'image/webp'::text]))),
    CONSTRAINT benefit_evidence_original_name_check CHECK (((length(original_name) >= 1) AND (length(original_name) <= 255)))
);


ALTER TABLE public.benefit_evidence OWNER TO ghhf_owner;

--
-- Name: broadcast_deliveries; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.broadcast_deliveries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    job_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    user_id uuid NOT NULL,
    channel text NOT NULL,
    status text NOT NULL,
    provider_code text NOT NULL,
    attempt_count integer DEFAULT 1 NOT NULL,
    error_message text,
    delivered_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT broadcast_deliveries_attempt_count_check CHECK ((attempt_count > 0)),
    CONSTRAINT broadcast_deliveries_channel_check CHECK ((channel = ANY (ARRAY['IN_APP'::text, 'SMS'::text, 'WHATSAPP'::text, 'EMAIL'::text]))),
    CONSTRAINT broadcast_deliveries_error_message_check CHECK (((error_message IS NULL) OR (length(error_message) <= 1000))),
    CONSTRAINT broadcast_deliveries_provider_code_check CHECK ((provider_code = ANY (ARRAY['IN_APP'::text, 'SIMULATED'::text, 'DISABLED'::text]))),
    CONSTRAINT broadcast_deliveries_status_check CHECK ((status = ANY (ARRAY['DELIVERED'::text, 'SIMULATED'::text, 'FAILED'::text, 'SKIPPED'::text])))
);


ALTER TABLE public.broadcast_deliveries OWNER TO ghhf_owner;

--
-- Name: broadcast_delivery_attempts; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.broadcast_delivery_attempts (
    id bigint NOT NULL,
    delivery_id uuid NOT NULL,
    attempt_no integer NOT NULL,
    status text NOT NULL,
    provider_code text NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT broadcast_delivery_attempts_attempt_no_check CHECK ((attempt_no > 0)),
    CONSTRAINT broadcast_delivery_attempts_error_message_check CHECK (((error_message IS NULL) OR (length(error_message) <= 1000))),
    CONSTRAINT broadcast_delivery_attempts_provider_code_check CHECK ((provider_code = ANY (ARRAY['IN_APP'::text, 'SIMULATED'::text, 'DISABLED'::text]))),
    CONSTRAINT broadcast_delivery_attempts_status_check CHECK ((status = ANY (ARRAY['DELIVERED'::text, 'SIMULATED'::text, 'FAILED'::text, 'SKIPPED'::text])))
);


ALTER TABLE public.broadcast_delivery_attempts OWNER TO ghhf_owner;

--
-- Name: broadcast_delivery_attempts_id_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.broadcast_delivery_attempts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.broadcast_delivery_attempts_id_seq OWNER TO ghhf_owner;

--
-- Name: broadcast_delivery_attempts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: ghhf_owner
--

ALTER SEQUENCE public.broadcast_delivery_attempts_id_seq OWNED BY public.broadcast_delivery_attempts.id;


--
-- Name: broadcast_jobs; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.broadcast_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    channel text NOT NULL,
    scheduled_at timestamp with time zone NOT NULL,
    status text DEFAULT 'QUEUED'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    locked_at timestamp with time zone,
    last_error text,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT broadcast_jobs_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT broadcast_jobs_channel_check CHECK ((channel = ANY (ARRAY['IN_APP'::text, 'SMS'::text, 'WHATSAPP'::text, 'EMAIL'::text]))),
    CONSTRAINT broadcast_jobs_last_error_check CHECK (((last_error IS NULL) OR (length(last_error) <= 1000))),
    CONSTRAINT broadcast_jobs_status_check CHECK ((status = ANY (ARRAY['QUEUED'::text, 'SCHEDULED'::text, 'PROCESSING'::text, 'COMPLETED'::text, 'FAILED'::text, 'CANCELLED'::text])))
);


ALTER TABLE public.broadcast_jobs OWNER TO ghhf_owner;

--
-- Name: broadcast_message_templates; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.broadcast_message_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_key text NOT NULL,
    version integer NOT NULL,
    channel text NOT NULL,
    subject text NOT NULL,
    body text NOT NULL,
    active boolean DEFAULT false NOT NULL,
    created_by uuid NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT broadcast_message_templates_body_check CHECK (((length(btrim(body)) >= 1) AND (length(btrim(body)) <= 10000))),
    CONSTRAINT broadcast_message_templates_channel_check CHECK ((channel = ANY (ARRAY['IN_APP'::text, 'SMS'::text, 'WHATSAPP'::text, 'EMAIL'::text]))),
    CONSTRAINT broadcast_message_templates_check CHECK (((approved_by IS NULL) OR (approved_by <> created_by))),
    CONSTRAINT broadcast_message_templates_subject_check CHECK (((length(btrim(subject)) >= 1) AND (length(btrim(subject)) <= 200))),
    CONSTRAINT broadcast_message_templates_version_check CHECK ((version > 0))
);


ALTER TABLE public.broadcast_message_templates OWNER TO ghhf_owner;

--
-- Name: broadcast_settings; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.broadcast_settings (
    setting_key text NOT NULL,
    setting_value jsonb NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT broadcast_settings_setting_value_check CHECK ((jsonb_typeof(setting_value) = ANY (ARRAY['object'::text, 'array'::text, 'string'::text, 'number'::text, 'boolean'::text])))
);


ALTER TABLE public.broadcast_settings OWNER TO ghhf_owner;

--
-- Name: campaign_classification_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.campaign_classification_history (
    campaign_id uuid NOT NULL,
    classification text NOT NULL,
    actor_id uuid NOT NULL,
    reason text NOT NULL,
    classified_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT campaign_classification_history_classification_check CHECK ((classification = ANY (ARRAY['RESTRICTED'::text, 'UNRESTRICTED'::text]))),
    CONSTRAINT campaign_classification_history_reason_check CHECK (((length(btrim(reason)) >= 1) AND (length(btrim(reason)) <= 500)))
);


ALTER TABLE public.campaign_classification_history OWNER TO ghhf_owner;

--
-- Name: campaign_popup_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.campaign_popup_history (
    campaign_id uuid NOT NULL,
    user_id uuid NOT NULL,
    last_displayed_at timestamp with time zone NOT NULL,
    display_count integer DEFAULT 1 NOT NULL,
    CONSTRAINT campaign_popup_history_display_count_check CHECK ((display_count > 0))
);


ALTER TABLE public.campaign_popup_history OWNER TO ghhf_owner;

--
-- Name: campaign_recipients; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.campaign_recipients (
    campaign_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role_code text NOT NULL,
    eligible boolean DEFAULT true NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT campaign_recipients_role_code_check CHECK ((role_code = ANY (ARRAY['ADMIN'::text, 'SUB_ADMIN'::text, 'EMPLOYEE'::text, 'AGENT'::text, 'SUB_AGENT'::text, 'MEMBER'::text])))
);


ALTER TABLE public.campaign_recipients OWNER TO ghhf_owner;

--
-- Name: cms_published_media_v1; Type: VIEW; Schema: public; Owner: ghhf_owner
--

CREATE VIEW public.cms_published_media_v1 WITH (security_barrier='true') AS
 WITH published AS (
         SELECT DISTINCT ON ((workspace_records.payload ->> 'website_collection'::text), (workspace_records.payload ->> 'website_slug'::text)) workspace_records.payload
           FROM public.workspace_records
          WHERE ((workspace_records.module_key = 'cms'::text) AND (workspace_records.status = 'PUBLISHED'::text) AND ((workspace_records.payload ->> 'website_visibility'::text) = 'PUBLIC_WEBSITE'::text) AND ((workspace_records.payload ->> 'website_slug'::text) ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (length((workspace_records.payload ->> 'website_slug'::text)) <= 100) AND (jsonb_typeof((workspace_records.payload -> 'summary'::text)) = 'string'::text) AND ((length(btrim((workspace_records.payload ->> 'summary'::text))) >= 1) AND (length(btrim((workspace_records.payload ->> 'summary'::text))) <= 600)) AND (jsonb_typeof((workspace_records.payload -> 'body'::text)) = 'string'::text) AND (length((workspace_records.payload ->> 'body'::text)) <= 12000) AND ((workspace_records.payload ->> 'website_collection'::text) = ANY (ARRAY['management'::text, 'team'::text, 'projects'::text, 'impact'::text, 'gallery'::text, 'news'::text, 'achievements'::text, 'certifications'::text, 'testimonials'::text, 'transparency'::text, 'beti-yojana'::text, 'shaadi-yojana'::text, 'campaigns'::text, 'events'::text, 'contact'::text, 'announcements'::text, 'hero'::text, 'homepage'::text, 'work'::text, 'about'::text, 'president'::text, 'mission'::text, 'objectives'::text, 'solutions'::text, 'company'::text, 'social'::text, 'navigation'::text, 'footer'::text, 'seo'::text])))
          ORDER BY (workspace_records.payload ->> 'website_collection'::text), (workspace_records.payload ->> 'website_slug'::text), workspace_records.updated_at DESC, workspace_records.id
        )
 SELECT id,
    module_key,
    archived_at,
    visibility,
    mime_type,
    file_data
   FROM public.workspace_media m
  WHERE ((module_key = 'cms'::text) AND (archived_at IS NULL) AND (visibility <> 'PRIVATE'::text) AND (EXISTS ( SELECT 1
           FROM published p
          WHERE (((m.mime_type = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'image/webp'::text])) AND (((m.id)::text = (p.payload ->> 'website_public_image_id'::text)) OR (((p.payload ->> 'website_collection'::text) = 'hero'::text) AND ((m.id)::text = (p.payload ->> 'website_mobile_image_id'::text))))) OR ((m.mime_type = 'application/pdf'::text) AND ((p.payload ->> 'website_collection'::text) = 'certifications'::text) AND ((m.id)::text = (p.payload ->> 'website_public_pdf_id'::text)))))));


ALTER VIEW public.cms_published_media_v1 OWNER TO ghhf_owner;

--
-- Name: collection_payer_photos; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.collection_payer_photos (
    collection_id uuid NOT NULL,
    payer_id uuid,
    source_kyc_id uuid,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    sha256 text NOT NULL,
    verified_by uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT collection_payer_photos_check CHECK (public.is_collection_image(mime_type, file_data)),
    CONSTRAINT collection_payer_photos_check1 CHECK ((sha256 = encode(public.digest(file_data, 'sha256'::text), 'hex'::text)))
);


ALTER TABLE public.collection_payer_photos OWNER TO ghhf_owner;

--
-- Name: collection_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.collection_records (
    id uuid NOT NULL
);


ALTER TABLE public.collection_records OWNER TO ghhf_owner;

--
-- Name: death_claim_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.death_claim_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    claim_id uuid NOT NULL,
    category text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    sha256 text NOT NULL,
    file_data bytea NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.death_claim_documents OWNER TO ghhf_owner;

--
-- Name: death_claim_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.death_claim_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    claim_id uuid NOT NULL,
    previous_status text,
    new_status text NOT NULL,
    actor_id uuid NOT NULL,
    actor_role text NOT NULL,
    remarks text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.death_claim_history OWNER TO ghhf_owner;

--
-- Name: death_claims; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.death_claims (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_reference text NOT NULL,
    requester_id uuid NOT NULL,
    requester_role text NOT NULL,
    deceased_user_id uuid,
    deceased_user_id_verified boolean DEFAULT false NOT NULL,
    claimant_name text NOT NULL,
    claimant_relationship text NOT NULL,
    claimant_category text NOT NULL,
    claimant_mobile text,
    claimant_email text,
    claimant_address text,
    death_date date,
    death_place text,
    death_cause text,
    death_certificate_number text,
    death_certificate_authority text,
    certificate_issue_date date,
    membership_eligible boolean DEFAULT false NOT NULL,
    membership_eligible_from date,
    normal_deadline date,
    is_late boolean DEFAULT false NOT NULL,
    late_exception boolean DEFAULT false NOT NULL,
    late_exception_reason text,
    late_exception_decided_by uuid,
    late_exception_decided_at timestamp with time zone,
    benefit_amount numeric(18,2),
    status text DEFAULT 'DRAFT'::text NOT NULL,
    current_holder_id uuid,
    current_holder_role text,
    routing_reason text,
    approved_amount numeric(18,2),
    approving_admin_id uuid,
    approval_remarks text,
    approved_at timestamp with time zone,
    bank_account_holder text,
    bank_account_number text,
    bank_ifsc text,
    documents jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    form_details jsonb DEFAULT '{}'::jsonb NOT NULL,
    review_checks jsonb DEFAULT '{}'::jsonb NOT NULL,
    assigned_agent_id uuid,
    submitted_at timestamp with time zone,
    CONSTRAINT death_claims_approved_amount_check CHECK (((approved_amount IS NULL) OR (approved_amount > (0)::numeric))),
    CONSTRAINT death_claims_benefit_amount_check CHECK (((benefit_amount IS NULL) OR (benefit_amount > (0)::numeric))),
    CONSTRAINT death_claims_death_date_check CHECK ((death_date <= CURRENT_DATE)),
    CONSTRAINT death_claims_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING_AGENT_REVIEW'::text, 'CORRECTION_REQUIRED'::text, 'PENDING_ADMIN_REVIEW'::text, 'UNDER_VERIFICATION'::text, 'LATE_APPLICATION_REVIEW'::text, 'APPROVED'::text, 'REJECTED'::text, 'CANCELLED'::text])))
);


ALTER TABLE public.death_claims OWNER TO ghhf_owner;

--
-- Name: death_verification_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.death_verification_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    verified_by uuid NOT NULL,
    evidence_reference text,
    reason text,
    verified_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.death_verification_records OWNER TO ghhf_owner;

--
-- Name: designations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.designations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    active boolean DEFAULT true NOT NULL
);


ALTER TABLE public.designations OWNER TO ghhf_owner;

--
-- Name: document_templates; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.document_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_type text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    name text NOT NULL,
    description text,
    template_html text NOT NULL,
    template_css text,
    placeholders jsonb DEFAULT '[]'::jsonb NOT NULL,
    is_draft boolean DEFAULT true NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT document_templates_document_type_check CHECK ((document_type = ANY (ARRAY['ID_CARD'::text, 'APPOINTMENT_LETTER'::text])))
);


ALTER TABLE public.document_templates OWNER TO ghhf_owner;

--
-- Name: donation_broadcast_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.donation_broadcast_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.donation_broadcast_audit_id_seq OWNER TO ghhf_owner;

--
-- Name: donation_broadcast_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: ghhf_owner
--

ALTER SEQUENCE public.donation_broadcast_audit_id_seq OWNED BY public.donation_broadcast_audit.id;


--
-- Name: donation_campaigns; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.donation_campaigns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_id uuid NOT NULL,
    title text NOT NULL,
    purpose text NOT NULL,
    description text NOT NULL,
    target_amount numeric(18,2) NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    image_file_id uuid,
    status text DEFAULT 'APPROVED'::text NOT NULL,
    created_by uuid NOT NULL,
    approved_by uuid NOT NULL,
    paused_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    audience_roles text[] DEFAULT ARRAY['ADMIN'::text, 'SUB_ADMIN'::text, 'EMPLOYEE'::text, 'AGENT'::text, 'SUB_AGENT'::text, 'MEMBER'::text] NOT NULL,
    fund_classification text,
    CONSTRAINT donation_campaigns_audience_roles_check CHECK ((((cardinality(audience_roles) >= 1) AND (cardinality(audience_roles) <= 6)) AND (audience_roles <@ ARRAY['ADMIN'::text, 'SUB_ADMIN'::text, 'EMPLOYEE'::text, 'AGENT'::text, 'SUB_AGENT'::text, 'MEMBER'::text]))),
    CONSTRAINT donation_campaigns_check CHECK ((ends_at > starts_at)),
    CONSTRAINT donation_campaigns_fund_classification_check CHECK ((fund_classification = ANY (ARRAY['RESTRICTED'::text, 'UNRESTRICTED'::text]))),
    CONSTRAINT donation_campaigns_status_check CHECK ((status = ANY (ARRAY['APPROVED'::text, 'ACTIVE'::text, 'PAUSED'::text, 'COMPLETED'::text, 'EXPIRED'::text, 'CANCELLED'::text]))),
    CONSTRAINT donation_campaigns_target_amount_check CHECK ((target_amount > (0)::numeric)),
    CONSTRAINT donation_campaigns_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 200)))
);


ALTER TABLE public.donation_campaigns OWNER TO ghhf_owner;

--
-- Name: donation_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.donation_records (
    id uuid NOT NULL
);


ALTER TABLE public.donation_records OWNER TO ghhf_owner;

--
-- Name: donation_requests; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.donation_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    requester_id uuid NOT NULL,
    requester_role text NOT NULL,
    title text NOT NULL,
    purpose text NOT NULL,
    description text NOT NULL,
    requested_amount numeric(18,2) NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    submitted_at timestamp with time zone,
    approved_by uuid,
    approved_at timestamp with time zone,
    rejected_by uuid,
    rejected_at timestamp with time zone,
    decision_reason text,
    campaign_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT donation_requests_check CHECK ((ends_at > starts_at)),
    CONSTRAINT donation_requests_check1 CHECK (((approved_by IS NULL) OR (approved_by <> requester_id))),
    CONSTRAINT donation_requests_check2 CHECK (((status <> 'APPROVED'::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL)))),
    CONSTRAINT donation_requests_check3 CHECK (((status <> 'REJECTED'::text) OR ((rejected_by IS NOT NULL) AND (rejected_at IS NOT NULL)))),
    CONSTRAINT donation_requests_decision_reason_check CHECK (((decision_reason IS NULL) OR (length(decision_reason) <= 1000))),
    CONSTRAINT donation_requests_description_check CHECK (((length(btrim(description)) >= 1) AND (length(btrim(description)) <= 10000))),
    CONSTRAINT donation_requests_purpose_check CHECK (((length(btrim(purpose)) >= 1) AND (length(btrim(purpose)) <= 1000))),
    CONSTRAINT donation_requests_requested_amount_check CHECK ((requested_amount > (0)::numeric)),
    CONSTRAINT donation_requests_requester_role_check CHECK ((requester_role = ANY (ARRAY['ADMIN'::text, 'SUB_ADMIN'::text, 'EMPLOYEE'::text, 'AGENT'::text, 'SUB_AGENT'::text, 'MEMBER'::text]))),
    CONSTRAINT donation_requests_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'ACTIVE'::text, 'PAUSED'::text, 'COMPLETED'::text, 'EXPIRED'::text, 'CANCELLED'::text]))),
    CONSTRAINT donation_requests_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 200)))
);


ALTER TABLE public.donation_requests OWNER TO ghhf_owner;

--
-- Name: employee_attendance_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_attendance_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    attendance_id uuid NOT NULL,
    evidence_type character varying(30) NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    file_path text NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
    uploaded_by uuid NOT NULL,
    content bytea,
    latitude double precision,
    longitude double precision,
    accuracy_meters double precision
);


ALTER TABLE public.employee_attendance_evidence OWNER TO ghhf_owner;

--
-- Name: employee_attendance_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_attendance_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    attendance_id uuid NOT NULL,
    previous_status character varying(30),
    new_status character varying(30) NOT NULL,
    actor_id uuid NOT NULL,
    actor_role character varying(30) NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_attendance_history OWNER TO ghhf_owner;

--
-- Name: employee_departments; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_departments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(150) NOT NULL,
    code character varying(50) NOT NULL,
    description text,
    head_user_id uuid,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_departments OWNER TO ghhf_owner;

--
-- Name: employee_document_versions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_document_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    document_type character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    file_path text NOT NULL,
    file_hash text NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_document_versions OWNER TO ghhf_owner;

--
-- Name: employee_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    document_type character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    document_status character varying(30) DEFAULT 'draft'::character varying NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    file_path text NOT NULL,
    file_hash text NOT NULL,
    uploaded_by uuid NOT NULL,
    issued_by uuid,
    issued_at timestamp with time zone,
    document_reference text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    content bytea,
    CONSTRAINT employee_documents_status_check CHECK (((document_status)::text = ANY ((ARRAY['draft'::character varying, 'issued'::character varying, 'revoked'::character varying, 'superseded'::character varying])::text[])))
);


ALTER TABLE public.employee_documents OWNER TO ghhf_owner;

--
-- Name: employee_field_locations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_field_locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(150) NOT NULL,
    address text NOT NULL,
    city character varying(100),
    state character varying(100),
    country character varying(100),
    pincode character varying(20),
    latitude double precision,
    longitude double precision,
    authorized_radius_meters integer,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_field_locations OWNER TO ghhf_owner;

--
-- Name: employee_incentive_records; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_incentive_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    incentive_rule_id uuid NOT NULL,
    calculation_inputs jsonb DEFAULT '{}'::jsonb NOT NULL,
    calculated_amount numeric(18,2) DEFAULT 0 NOT NULL,
    source_event_id uuid,
    approval_status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    approval_actor_id uuid,
    approval_at timestamp with time zone,
    salary_inclusion_id uuid,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_incentive_records OWNER TO ghhf_owner;

--
-- Name: employee_incentive_rules; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_incentive_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    eligible_employee_id uuid,
    eligible_designation_id uuid,
    calculation_method character varying(50) NOT NULL,
    monetary_base numeric(18,2),
    rate numeric(18,2),
    amount numeric(18,2),
    effective_from date DEFAULT CURRENT_DATE NOT NULL,
    effective_to date,
    source_event character varying(100),
    targets jsonb DEFAULT '{}'::jsonb NOT NULL,
    applicable_limits jsonb DEFAULT '{}'::jsonb NOT NULL,
    rule_version text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    approval_required boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_incentive_rules OWNER TO ghhf_owner;

--
-- Name: employee_leave_balances; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_leave_balances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    leave_type_id uuid NOT NULL,
    monthly_allowance integer DEFAULT 0 NOT NULL,
    approved_leave integer DEFAULT 0 NOT NULL,
    pending_leave integer DEFAULT 0 NOT NULL,
    remaining_leave integer DEFAULT 0 NOT NULL,
    leave_period text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_leave_balances OWNER TO ghhf_owner;

--
-- Name: employee_number_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.employee_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.employee_number_seq OWNER TO ghhf_owner;

--
-- Name: employee_office_locations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_office_locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(150) NOT NULL,
    address text NOT NULL,
    city character varying(100),
    state character varying(100),
    country character varying(100),
    pincode character varying(20),
    latitude double precision,
    longitude double precision,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    authorized_radius_meters integer
);


ALTER TABLE public.employee_office_locations OWNER TO ghhf_owner;

--
-- Name: employee_profiles; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_profiles (
    user_id uuid NOT NULL,
    employee_number text DEFAULT ('EMP-'::text || lpad((nextval('public.employee_number_seq'::regclass))::text, 8, '0'::text)) NOT NULL,
    phone text,
    address text,
    department text,
    joining_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_profiles OWNER TO ghhf_owner;

--
-- Name: employee_salary_components; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_salary_components (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salary_record_id uuid NOT NULL,
    component_name character varying(150) NOT NULL,
    component_type character varying(50) NOT NULL,
    amount numeric(18,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_salary_components OWNER TO ghhf_owner;

--
-- Name: employee_salary_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_salary_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    salary_record_id uuid NOT NULL,
    previous_status character varying(30),
    new_status character varying(30) NOT NULL,
    actor_id uuid NOT NULL,
    actor_role character varying(30) NOT NULL,
    remarks text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_salary_history OWNER TO ghhf_owner;

--
-- Name: employee_task_assignments; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_task_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    assigned_to uuid NOT NULL,
    assigned_by uuid NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_task_assignments OWNER TO ghhf_owner;

--
-- Name: employee_task_updates; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_task_updates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    updated_by uuid NOT NULL,
    progress_percentage integer DEFAULT 0 NOT NULL,
    status text,
    completion_evidence jsonb DEFAULT '[]'::jsonb NOT NULL,
    review_remarks text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_task_updates OWNER TO ghhf_owner;

--
-- Name: employee_work_report_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_work_report_evidence (
    report_id uuid NOT NULL,
    mime_type text NOT NULL,
    content bytea NOT NULL,
    CONSTRAINT employee_work_report_evidence_content_check CHECK (((octet_length(content) >= 1) AND (octet_length(content) <= 4194304))),
    CONSTRAINT employee_work_report_evidence_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text])))
);


ALTER TABLE public.employee_work_report_evidence OWNER TO ghhf_owner;

--
-- Name: employee_work_reports; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_work_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_date date NOT NULL,
    employee_id uuid NOT NULL,
    completed_activities text NOT NULL,
    pending_responsibilities text,
    work_description text,
    challenges text,
    supporting_attachments jsonb DEFAULT '[]'::jsonb NOT NULL,
    submission_history jsonb DEFAULT '[]'::jsonb NOT NULL,
    admin_review text,
    authorized_feedback text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    feedback_employee_id uuid
);


ALTER TABLE public.employee_work_reports OWNER TO ghhf_owner;

--
-- Name: employee_work_schedules; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.employee_work_schedules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    standard_working_hours interval NOT NULL,
    working_days integer NOT NULL,
    break_duration_minutes integer,
    late_threshold_minutes integer,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.employee_work_schedules OWNER TO ghhf_owner;

--
-- Name: fc_change; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_change (
    seq bigint NOT NULL,
    uid uuid,
    active boolean NOT NULL,
    at_time timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    tx bigint DEFAULT txid_current() NOT NULL,
    audit_id bigint
);


ALTER TABLE public.fc_change OWNER TO ghhf_owner;

--
-- Name: fc_change_seq_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

ALTER TABLE public.fc_change ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.fc_change_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: fc_gate; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_gate (
    singleton boolean NOT NULL,
    enabled_by uuid,
    enabled_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT fc_gate_singleton_check CHECK (singleton)
);


ALTER TABLE public.fc_gate OWNER TO ghhf_owner;

--
-- Name: fc_identity; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_identity (
    uid uuid NOT NULL,
    role_name text NOT NULL
);


ALTER TABLE public.fc_identity OWNER TO ghhf_owner;

--
-- Name: fc_member; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_member (
    member uuid NOT NULL,
    sponsor uuid NOT NULL,
    rank_no bigint NOT NULL,
    added timestamp with time zone NOT NULL,
    audit_id bigint
);


ALTER TABLE public.fc_member OWNER TO ghhf_owner;

--
-- Name: fc_origin; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_origin (
    member uuid NOT NULL,
    sponsor uuid,
    at_time timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


ALTER TABLE public.fc_origin OWNER TO ghhf_owner;

--
-- Name: fc_outcome; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_outcome (
    collection uuid NOT NULL,
    result text NOT NULL,
    receipt uuid,
    recorded timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


ALTER TABLE public.fc_outcome OWNER TO ghhf_owner;

--
-- Name: fc_parent; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_parent (
    tx bigint DEFAULT txid_current(),
    uid uuid NOT NULL,
    at_time timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    parent uuid,
    audit_id bigint
);


ALTER TABLE public.fc_parent OWNER TO ghhf_owner;

--
-- Name: fc_private_document; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_private_document (
    document_id uuid NOT NULL,
    bytes bytea NOT NULL,
    CONSTRAINT fc_private_document_bytes_check CHECK ((octet_length(bytes) > 0))
);


ALTER TABLE public.fc_private_document OWNER TO ghhf_owner;

--
-- Name: fc_registration; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_registration (
    member uuid NOT NULL,
    collection uuid
);


ALTER TABLE public.fc_registration OWNER TO ghhf_owner;

--
-- Name: fc_reversal; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_reversal (
    collection uuid NOT NULL,
    requested_by uuid NOT NULL,
    reason text NOT NULL,
    requested_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    CONSTRAINT fc_reversal_check CHECK (((approved_by IS NULL) OR (approved_by <> requested_by))),
    CONSTRAINT fc_reversal_reason_check CHECK ((length(TRIM(BOTH FROM reason)) >= 10))
);


ALTER TABLE public.fc_reversal OWNER TO ghhf_owner;

--
-- Name: fc_withdraw_key; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.fc_withdraw_key (
    owner_id uuid NOT NULL,
    nonce uuid NOT NULL,
    request_id uuid
);


ALTER TABLE public.fc_withdraw_key OWNER TO ghhf_owner;

--
-- Name: feature_flags; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.feature_flags (
    code character varying(100) NOT NULL,
    enabled boolean DEFAULT false NOT NULL
);


ALTER TABLE public.feature_flags OWNER TO ghhf_owner;

--
-- Name: financial_account_mappings; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_account_mappings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    record_type text NOT NULL,
    category text NOT NULL,
    payment_method text NOT NULL,
    debit_account_id uuid NOT NULL,
    credit_account_id uuid NOT NULL,
    active boolean DEFAULT false NOT NULL,
    configured_by uuid,
    configured_at timestamp with time zone,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_account_mappings_check CHECK ((debit_account_id <> credit_account_id)),
    CONSTRAINT financial_account_mappings_record_type_check CHECK ((record_type = ANY (ARRAY['COLLECTION'::text, 'DONATION'::text])))
);


ALTER TABLE public.financial_account_mappings OWNER TO ghhf_owner;

--
-- Name: financial_accounts; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    account_type text NOT NULL,
    active boolean DEFAULT false NOT NULL,
    opening_balance numeric(18,2) DEFAULT 0 NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_accounts_account_type_check CHECK ((account_type = ANY (ARRAY['CASH'::text, 'BANK'::text, 'AGENT_RECEIVABLE'::text, 'DONATION_INCOME'::text, 'COLLECTION_CLEARING'::text, 'OTHER'::text, 'CHEQUE_CLEARING'::text, 'LIABILITY'::text, 'FUND_BALANCE'::text, 'COLLECTION_INCOME'::text, 'EXPENSE'::text])))
);


ALTER TABLE public.financial_accounts OWNER TO ghhf_owner;

--
-- Name: financial_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    entity_type character varying(16) NOT NULL,
    collection_id uuid,
    donation_id uuid,
    original_name character varying(255) NOT NULL,
    mime_type character varying(80) NOT NULL,
    file_data bytea NOT NULL,
    file_size integer NOT NULL,
    sha256 character(64) NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    evidence_kind text,
    CONSTRAINT financial_evidence_check CHECK ((octet_length(file_data) = file_size)),
    CONSTRAINT financial_evidence_check1 CHECK (((((entity_type)::text = 'COLLECTION'::text) AND (collection_id IS NOT NULL) AND (donation_id IS NULL)) OR (((entity_type)::text = 'DONATION'::text) AND (donation_id IS NOT NULL) AND (collection_id IS NULL)))),
    CONSTRAINT financial_evidence_entity_type_check CHECK (((entity_type)::text = ANY ((ARRAY['COLLECTION'::character varying, 'DONATION'::character varying])::text[]))),
    CONSTRAINT financial_evidence_evidence_kind_check CHECK ((evidence_kind = ANY (ARRAY['CASH'::text, 'BANK_TRANSFER'::text, 'CHEQUE'::text, 'UPI_RECORDED'::text, 'CHEQUE_CLEARANCE'::text]))),
    CONSTRAINT financial_evidence_file_size_check CHECK (((file_size >= 1) AND (file_size <= 5242880))),
    CONSTRAINT financial_evidence_mime_type_check CHECK (((mime_type)::text = ANY ((ARRAY['application/pdf'::character varying, 'image/jpeg'::character varying, 'image/png'::character varying])::text[]))),
    CONSTRAINT financial_evidence_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))
);


ALTER TABLE public.financial_evidence OWNER TO ghhf_owner;

--
-- Name: financial_idempotency; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_idempotency (
    actor_id uuid NOT NULL,
    idempotency_key character varying(128) NOT NULL,
    operation character varying(100) NOT NULL,
    request_hash character(64) NOT NULL,
    response_status smallint,
    response_body jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_idempotency_check CHECK ((((response_status IS NULL) AND (response_body IS NULL)) OR (((response_status >= 200) AND (response_status <= 299)) AND (response_body IS NOT NULL)))),
    CONSTRAINT financial_idempotency_idempotency_key_check CHECK (((length((idempotency_key)::text) >= 8) AND (length((idempotency_key)::text) <= 128))),
    CONSTRAINT financial_idempotency_request_hash_check CHECK ((request_hash ~ '^[0-9a-f]{64}$'::text))
);


ALTER TABLE public.financial_idempotency OWNER TO ghhf_owner;

--
-- Name: financial_journal_lines; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_journal_lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    journal_id uuid NOT NULL,
    account_id uuid NOT NULL,
    side text NOT NULL,
    amount numeric(18,2) NOT NULL,
    line_memo text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_journal_lines_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT financial_journal_lines_side_check CHECK ((side = ANY (ARRAY['DEBIT'::text, 'CREDIT'::text])))
);


ALTER TABLE public.financial_journal_lines OWNER TO ghhf_owner;

--
-- Name: financial_journals; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_journals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    journal_identifier text NOT NULL,
    transaction_id uuid NOT NULL,
    posting_date date NOT NULL,
    accounting_classification text NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    posting_actor uuid NOT NULL,
    posted_at timestamp with time zone,
    reversal_of uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_journals_check CHECK (((reversal_of IS NULL) OR (status = 'REVERSED'::text))),
    CONSTRAINT financial_journals_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'POSTED'::text, 'REVERSED'::text])))
);


ALTER TABLE public.financial_journals OWNER TO ghhf_owner;

--
-- Name: financial_payment_methods; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_payment_methods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    manual_only boolean DEFAULT true NOT NULL,
    active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.financial_payment_methods OWNER TO ghhf_owner;

--
-- Name: financial_receipts; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_number text NOT NULL,
    transaction_id uuid NOT NULL,
    recipient_name text NOT NULL,
    amount numeric(18,2) NOT NULL,
    payment_method text,
    transaction_date date NOT NULL,
    approval_date timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_receipts_amount_check CHECK ((amount > (0)::numeric))
);


ALTER TABLE public.financial_receipts OWNER TO ghhf_owner;

--
-- Name: financial_reconciliation_items; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_reconciliation_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reconciliation_id uuid NOT NULL,
    transaction_id uuid,
    expected_amount numeric(18,2) NOT NULL,
    actual_amount numeric(18,2) NOT NULL,
    status text NOT NULL,
    reason text,
    CONSTRAINT financial_reconciliation_items_status_check CHECK ((status = ANY (ARRAY['MATCHED'::text, 'VARIANCE'::text, 'RESOLVED'::text])))
);


ALTER TABLE public.financial_reconciliation_items OWNER TO ghhf_owner;

--
-- Name: financial_reconciliations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_reconciliations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reconciliation_type text NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    prepared_by uuid NOT NULL,
    verified_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_reconciliations_check CHECK ((period_end >= period_start)),
    CONSTRAINT financial_reconciliations_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PREPARED'::text, 'VERIFIED'::text, 'COMPLETE'::text])))
);


ALTER TABLE public.financial_reconciliations OWNER TO ghhf_owner;

--
-- Name: financial_reference_registry; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_reference_registry (
    namespace text NOT NULL,
    method text NOT NULL,
    reference text NOT NULL,
    source_table text NOT NULL,
    source_id uuid NOT NULL,
    CONSTRAINT financial_reference_registry_namespace_check CHECK ((namespace = ANY (ARRAY['financial-payment'::text, 'agent-deposit'::text]))),
    CONSTRAINT financial_reference_registry_source_table_check CHECK ((source_table = ANY (ARRAY['financial_collections'::text, 'financial_donations'::text, 'agent_deposits'::text])))
);


ALTER TABLE public.financial_reference_registry OWNER TO ghhf_owner;

--
-- Name: financial_review_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_review_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    record_type text NOT NULL,
    record_id uuid NOT NULL,
    action text NOT NULL,
    actor_id uuid NOT NULL,
    reason text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT financial_review_history_action_check CHECK ((action = ANY (ARRAY['SUBMIT'::text, 'VERIFY'::text, 'APPROVE'::text, 'REJECT'::text, 'REVERSE'::text]))),
    CONSTRAINT financial_review_history_record_type_check CHECK ((record_type = ANY (ARRAY['COLLECTION'::text, 'DONATION'::text])))
);


ALTER TABLE public.financial_review_history OWNER TO ghhf_owner;

--
-- Name: financial_settings; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_settings (
    id smallint DEFAULT 1 NOT NULL,
    currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    collection_limit numeric(14,2) DEFAULT 100000.00 NOT NULL,
    donation_limit numeric(14,2) DEFAULT 1000000.00 NOT NULL,
    live_finance_enabled boolean DEFAULT false NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    internal_finance_enabled boolean DEFAULT false NOT NULL,
    receipt_prefix text DEFAULT 'GHHF'::text NOT NULL,
    CONSTRAINT financial_settings_collection_limit_check CHECK ((collection_limit > (0)::numeric)),
    CONSTRAINT financial_settings_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT financial_settings_donation_limit_check CHECK ((donation_limit > (0)::numeric)),
    CONSTRAINT financial_settings_id_check CHECK ((id = 1)),
    CONSTRAINT financial_settings_live_finance_enabled_check CHECK (((NOT live_finance_enabled) OR internal_finance_enabled))
);


ALTER TABLE public.financial_settings OWNER TO ghhf_owner;

--
-- Name: financial_transactions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.financial_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transaction_identifier text NOT NULL,
    record_type text NOT NULL,
    collection_id uuid,
    donation_id uuid,
    amount numeric(18,2) NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    posting_actor uuid,
    posted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deposit_id uuid,
    CONSTRAINT finance_transaction_source CHECK ((((record_type = 'COLLECTION'::text) AND (collection_id IS NOT NULL) AND (donation_id IS NULL) AND (deposit_id IS NULL)) OR ((record_type = 'DONATION'::text) AND (donation_id IS NOT NULL) AND (collection_id IS NULL) AND (deposit_id IS NULL)) OR ((record_type = 'AGENT_DEPOSIT'::text) AND (deposit_id IS NOT NULL) AND (collection_id IS NULL) AND (donation_id IS NULL)))),
    CONSTRAINT financial_transactions_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT financial_transactions_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'POSTED'::text, 'REVERSED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.financial_transactions OWNER TO ghhf_owner;

--
-- Name: financial_trial_balance; Type: VIEW; Schema: public; Owner: ghhf_owner
--

CREATE VIEW public.financial_trial_balance AS
 SELECT a.id AS account_id,
    a.code,
    a.name,
    a.account_type,
    COALESCE(sum(
        CASE
            WHEN (l.side = 'DEBIT'::text) THEN l.amount
            ELSE (0)::numeric
        END), (0)::numeric) AS debit_total,
    COALESCE(sum(
        CASE
            WHEN (l.side = 'CREDIT'::text) THEN l.amount
            ELSE (0)::numeric
        END), (0)::numeric) AS credit_total,
    COALESCE(sum(
        CASE
            WHEN (l.side = 'DEBIT'::text) THEN l.amount
            ELSE (- l.amount)
        END), (0)::numeric) AS debit_minus_credit
   FROM ((public.financial_accounts a
     LEFT JOIN public.financial_journal_lines l ON ((l.account_id = a.id)))
     LEFT JOIN public.financial_journals j ON (((j.id = l.journal_id) AND (j.status = 'POSTED'::text))))
  GROUP BY a.id, a.code, a.name, a.account_type;


ALTER VIEW public.financial_trial_balance OWNER TO ghhf_owner;

--
-- Name: his_benefit_claims; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.his_benefit_claims (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    claimant_id uuid NOT NULL,
    requester_role text NOT NULL,
    rule_id uuid NOT NULL,
    inputs jsonb NOT NULL,
    calculated_amount numeric(18,2) NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    review_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT his_benefit_claims_calculated_amount_check CHECK ((calculated_amount >= (0)::numeric)),
    CONSTRAINT his_benefit_claims_check CHECK (((reviewed_by IS NULL) OR (reviewed_by <> claimant_id))),
    CONSTRAINT his_benefit_claims_inputs_check CHECK ((jsonb_typeof(inputs) = 'object'::text)),
    CONSTRAINT his_benefit_claims_requester_role_check CHECK ((requester_role = ANY (ARRAY['SUB_ADMIN'::text, 'EMPLOYEE'::text, 'AGENT'::text, 'SUB_AGENT'::text, 'MEMBER'::text]))),
    CONSTRAINT his_benefit_claims_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'CANCELLED'::text])))
);


ALTER TABLE public.his_benefit_claims OWNER TO ghhf_owner;

--
-- Name: his_claim_history_id_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.his_claim_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.his_claim_history_id_seq OWNER TO ghhf_owner;

--
-- Name: his_claim_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: ghhf_owner
--

ALTER SEQUENCE public.his_claim_history_id_seq OWNED BY public.his_claim_history.id;


--
-- Name: identity_card_templates; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.identity_card_templates (
    version integer NOT NULL,
    settings jsonb NOT NULL,
    approved_by uuid NOT NULL,
    approved_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.identity_card_templates OWNER TO ghhf_owner;

--
-- Name: identity_card_templates_version_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

ALTER TABLE public.identity_card_templates ALTER COLUMN version ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.identity_card_templates_version_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: identity_cards; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.identity_cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    role_code character varying(30) NOT NULL,
    version integer NOT NULL,
    template_version integer,
    snapshot_key text NOT NULL,
    verification_key text NOT NULL,
    public_verification boolean DEFAULT false NOT NULL,
    status text NOT NULL,
    content bytea NOT NULL,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT identity_cards_content_check CHECK ((octet_length(content) > 0)),
    CONSTRAINT identity_cards_role_code_check CHECK (((role_code)::text <> 'ADMIN'::text)),
    CONSTRAINT identity_cards_status_check CHECK ((status = ANY (ARRAY['issued'::text, 'superseded'::text, 'revoked'::text]))),
    CONSTRAINT identity_cards_version_check CHECK ((version > 0))
);


ALTER TABLE public.identity_cards OWNER TO ghhf_owner;

--
-- Name: in_app_notifications; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.in_app_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    delivery_id uuid NOT NULL,
    campaign_id uuid NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.in_app_notifications OWNER TO ghhf_owner;

--
-- Name: incentive_calculation_previews; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.incentive_calculation_previews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    rules_version integer NOT NULL,
    scenario_name text NOT NULL,
    scenario_parameters jsonb NOT NULL,
    calculation_result jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.incentive_calculation_previews OWNER TO ghhf_owner;

--
-- Name: incentive_calculation_queue; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.incentive_calculation_queue (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trigger_type text NOT NULL,
    source_user_id uuid NOT NULL,
    calculating_for_user_id uuid NOT NULL,
    rules_version integer NOT NULL,
    base_amount numeric(14,2) NOT NULL,
    calculated_amount numeric(14,2),
    status text DEFAULT 'QUEUED'::text NOT NULL,
    error_message text,
    idempotency_key text,
    processed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    source_entity_id uuid,
    incentive_classification text,
    CONSTRAINT incentive_calculation_queue_status_check CHECK ((status = ANY (ARRAY['QUEUED'::text, 'PROCESSING'::text, 'COMPLETED'::text, 'FAILED'::text, 'DUPLICATE'::text]))),
    CONSTRAINT incentive_calculation_queue_trigger_type_check CHECK ((trigger_type = ANY (ARRAY['MEMBER_REGISTRATION'::text, 'SUB_AGENT_REGISTRATION'::text, 'COLLECTION_APPROVAL'::text, 'MEMBER_RENEWAL'::text, 'DONATION_RECEIVED'::text, 'MANUAL_RECALCULATION'::text])))
);


ALTER TABLE public.incentive_calculation_queue OWNER TO ghhf_owner;

--
-- Name: incentive_rule_versions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.incentive_rule_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version integer NOT NULL,
    previous_version integer,
    change_summary text NOT NULL,
    changed_by uuid,
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.incentive_rule_versions OWNER TO ghhf_owner;

--
-- Name: internal_broadcast_control; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.internal_broadcast_control (
    id integer NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    CONSTRAINT internal_broadcast_control_id_check CHECK ((id = 1))
);


ALTER TABLE public.internal_broadcast_control OWNER TO ghhf_owner;

--
-- Name: local_release_migrations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.local_release_migrations (
    version text NOT NULL,
    sha256 text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.local_release_migrations OWNER TO ghhf_owner;

--
-- Name: member_kyc_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.member_kyc_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    document_type text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    file_size integer NOT NULL,
    sha256 text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    uploaded_by uuid NOT NULL,
    reviewed_by uuid,
    review_reason text,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT member_kyc_documents_check CHECK ((octet_length(file_data) = file_size)),
    CONSTRAINT member_kyc_documents_document_type_check CHECK ((document_type = ANY (ARRAY['IDENTITY_PROOF'::text, 'ADDRESS_PROOF'::text, 'PHOTOGRAPH'::text, 'OTHER'::text]))),
    CONSTRAINT member_kyc_documents_file_size_check CHECK (((file_size >= 1) AND (file_size <= 5242880))),
    CONSTRAINT member_kyc_documents_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text]))),
    CONSTRAINT member_kyc_documents_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.member_kyc_documents OWNER TO ghhf_owner;

--
-- Name: notification_consents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.notification_consents (
    user_id uuid NOT NULL,
    channel text NOT NULL,
    consented boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_consents_channel_check CHECK ((channel = ANY (ARRAY['SMS'::text, 'WHATSAPP'::text, 'EMAIL'::text])))
);


ALTER TABLE public.notification_consents OWNER TO ghhf_owner;

--
-- Name: payment_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.payment_evidence (
    id uuid NOT NULL
);


ALTER TABLE public.payment_evidence OWNER TO ghhf_owner;

--
-- Name: permissions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.permissions (
    code character varying(120) NOT NULL,
    description text NOT NULL
);


ALTER TABLE public.permissions OWNER TO ghhf_owner;

--
-- Name: qa_fixture_provenance; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.qa_fixture_provenance (
    entity text NOT NULL,
    record_id uuid NOT NULL,
    evidence_source text NOT NULL,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT qa_fixture_provenance_check CHECK ((current_database() = 'ghhf_finance_qa'::name)),
    CONSTRAINT qa_fixture_provenance_entity_check CHECK ((entity = ANY (ARRAY['user'::text, 'collection'::text, 'donation'::text, 'campaign'::text, 'request'::text, 'receipt'::text, 'custody'::text, 'deposit'::text, 'allocation'::text, 'notification'::text, 'withdrawal'::text, 'account'::text, 'mapping'::text, 'workspace'::text]))),
    CONSTRAINT qa_fixture_provenance_evidence_source_check CHECK (((length(btrim(evidence_source)) >= 1) AND (length(btrim(evidence_source)) <= 200)))
);


ALTER TABLE public.qa_fixture_provenance OWNER TO ghhf_owner;

--
-- Name: registration_application_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.registration_application_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_id uuid,
    staged_token_hash text,
    application_type text NOT NULL,
    document_type text NOT NULL,
    document_subtype text,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    file_data bytea NOT NULL,
    sha256 text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    member_kyc_document_id uuid,
    reviewed_by uuid,
    review_reason text,
    reviewed_at timestamp with time zone,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT registration_application_documents_application_type_check CHECK ((application_type = ANY (ARRAY['MEMBERSHIP'::text, 'AGENT'::text]))),
    CONSTRAINT registration_application_documents_check CHECK ((octet_length(file_data) = file_size)),
    CONSTRAINT registration_application_documents_document_type_check CHECK ((document_type = ANY (ARRAY['PHOTOGRAPH'::text, 'IDENTITY_PROOF'::text, 'PAN_CARD'::text, 'ADDRESS_PROOF'::text, 'OTHER'::text]))),
    CONSTRAINT registration_application_documents_file_size_check CHECK (((file_size >= 1) AND (file_size <= 5242880))),
    CONSTRAINT registration_application_documents_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text]))),
    CONSTRAINT registration_application_documents_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.registration_application_documents OWNER TO ghhf_owner;

--
-- Name: registration_application_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.registration_application_history (
    id bigint NOT NULL,
    application_id uuid NOT NULL,
    previous_status text,
    new_status text NOT NULL,
    action text NOT NULL,
    actor_user_id uuid,
    actor_label text NOT NULL,
    reason text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.registration_application_history OWNER TO ghhf_owner;

--
-- Name: registration_application_history_id_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.registration_application_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.registration_application_history_id_seq OWNER TO ghhf_owner;

--
-- Name: registration_application_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: ghhf_owner
--

ALTER SEQUENCE public.registration_application_history_id_seq OWNED BY public.registration_application_history.id;


--
-- Name: registration_application_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.registration_application_seq
    START WITH 1001
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.registration_application_seq OWNER TO ghhf_owner;

--
-- Name: registration_applications; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.registration_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_ref text NOT NULL,
    application_type text NOT NULL,
    status text DEFAULT 'PENDING_REVIEW'::text NOT NULL,
    user_id uuid,
    full_name character varying(150) NOT NULL,
    father_name character varying(150) NOT NULL,
    mother_name character varying(150) NOT NULL,
    spouse_name character varying(150),
    date_of_birth date NOT NULL,
    gender character varying(32) NOT NULL,
    mobile_number character varying(20) NOT NULL,
    email character varying(254) NOT NULL,
    residential_address text NOT NULL,
    village_or_locality character varying(150) NOT NULL,
    city character varying(120) NOT NULL,
    district character varying(120) NOT NULL,
    state character varying(120) NOT NULL,
    pin_code character varying(10) NOT NULL,
    educational_qualification character varying(150),
    current_occupation character varying(150),
    relevant_experience text,
    preferred_working_district character varying(120),
    preferred_working_area character varying(150),
    reason_for_joining text,
    identity_document_type character varying(50),
    pan_provided boolean DEFAULT false NOT NULL,
    declaration_accepted boolean DEFAULT false NOT NULL,
    privacy_consent boolean DEFAULT false NOT NULL,
    consented_at timestamp with time zone,
    preferred_language character varying(8) DEFAULT 'en'::character varying NOT NULL,
    idempotency_key character varying(128),
    correction_reason text,
    rejection_reason text,
    review_notes text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reg_apps_agent_fields_chk CHECK (((application_type <> 'AGENT'::text) OR ((educational_qualification IS NOT NULL) AND (current_occupation IS NOT NULL) AND (relevant_experience IS NOT NULL) AND (preferred_working_district IS NOT NULL) AND (preferred_working_area IS NOT NULL) AND (reason_for_joining IS NOT NULL)))),
    CONSTRAINT registration_applications_application_type_check CHECK ((application_type = ANY (ARRAY['MEMBERSHIP'::text, 'AGENT'::text]))),
    CONSTRAINT registration_applications_gender_check CHECK (((gender)::text = ANY ((ARRAY['FEMALE'::character varying, 'MALE'::character varying, 'OTHER'::character varying, 'PREFER_NOT_TO_SAY'::character varying])::text[]))),
    CONSTRAINT registration_applications_preferred_language_check CHECK (((preferred_language)::text = ANY ((ARRAY['en'::character varying, 'hi'::character varying])::text[]))),
    CONSTRAINT registration_applications_status_check CHECK ((status = ANY (ARRAY['SUBMITTED'::text, 'PENDING_REVIEW'::text, 'UNDER_VERIFICATION'::text, 'CORRECTION_REQUIRED'::text, 'APPROVED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.registration_applications OWNER TO ghhf_owner;

--
-- Name: roles; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.roles (
    code character varying(30) NOT NULL,
    name character varying(100) NOT NULL
);


ALTER TABLE public.roles OWNER TO ghhf_owner;

--
-- Name: sessions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.sessions OWNER TO ghhf_owner;

--
-- Name: user_permissions; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.user_permissions (
    user_id uuid NOT NULL,
    permission_code character varying(120) NOT NULL,
    granted_by uuid NOT NULL,
    granted_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.user_permissions OWNER TO ghhf_owner;

--
-- Name: v_migration_provenance_reconciliation; Type: VIEW; Schema: public; Owner: ghhf_owner
--

CREATE VIEW public.v_migration_provenance_reconciliation AS
 SELECT version,
    sha256 AS ledger_sha256,
    applied_at,
        CASE
            WHEN (version = '095_incentive_approved_auto_post_master25_f_r8'::text) THEN (('LEDGER_DIGEST_DIFFERS_FROM_SOURCE: source=1b2a09a609eb5ff24cc49797219bdbd42dfecba1d2c574024ee2e87e4357e3dc, ledger='::text || sha256) || ' - PRESERVED AS-IS, NO REPLAY'::text)
            WHEN (version = '096_prepare_schema_master25_f_r8'::text) THEN 'PREVIOUSLY_MISSING_FROM_LEDGER: now recorded as schema_columns_present tag - PRESERVED AS-IS'::text
            WHEN (version ~~ '098_activate_incentive_rules_v2_master25_f_%'::text) THEN 'DUPLICATE_098_ENTRIES: two activation_record tags preserved - original event 552 timestamp retained - PRESERVED AS-IS'::text
            WHEN ((version ~~ '099_%'::text) OR (version ~~ '100_%'::text) OR (version ~~ '101_%'::text) OR (version ~~ '102_%'::text)) THEN 'NON_DIGEST_TAG: sha256 is a descriptive label not a cryptographic checksum - PRESERVED AS-IS'::text
            ELSE 'LEDGER_DIGEST_PRESENT'::text
        END AS provenance_note,
        CASE
            WHEN (sha256 ~ '^[0-9a-f]{64}$'::text) THEN true
            ELSE false
        END AS is_cryptographic_digest
   FROM public.local_release_migrations m
  WHERE (version >= '090'::text)
  ORDER BY version;


ALTER VIEW public.v_migration_provenance_reconciliation OWNER TO ghhf_owner;

--
-- Name: withdrawal_audit_log; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.withdrawal_audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    withdrawal_request_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    from_status text,
    to_status text NOT NULL,
    reason text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT withdrawal_audit_log_action_check CHECK ((action = ANY (ARRAY['SUBMITTED'::text, 'PARENT_REVIEW_STARTED'::text, 'PARENT_FORWARDED_TO_ADMIN'::text, 'PARENT_RETURNED_TO_SUB_AGENT'::text, 'ADMIN_APPROVED'::text, 'ADMIN_REJECTED'::text, 'PARENT_FINAL_APPROVED'::text, 'PARENT_FINAL_REJECTED'::text, 'PAYMENT_PROCESSED'::text, 'CANCELLED'::text])))
);


ALTER TABLE public.withdrawal_audit_log OWNER TO ghhf_owner;

--
-- Name: withdrawal_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.withdrawal_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    withdrawal_request_id uuid NOT NULL,
    document_type text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_size integer NOT NULL,
    sha256 character(64) NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT withdrawal_documents_document_type_check CHECK ((document_type = ANY (ARRAY['PAN_CARD'::text, 'AADHAAR_CARD'::text, 'BANK_ACCOUNT'::text]))),
    CONSTRAINT withdrawal_documents_file_size_check CHECK (((file_size >= 1) AND (file_size <= 5242880))),
    CONSTRAINT withdrawal_documents_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text]))),
    CONSTRAINT withdrawal_documents_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))
);


ALTER TABLE public.withdrawal_documents OWNER TO ghhf_owner;

--
-- Name: workspace_history; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.workspace_history (
    id bigint NOT NULL,
    record_id uuid NOT NULL,
    module_key text NOT NULL,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    old_value jsonb,
    new_value jsonb,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_history_action_check CHECK ((action = ANY (ARRAY['CREATE'::text, 'UPDATE'::text, 'SUBMIT'::text, 'APPROVE'::text, 'REJECT'::text, 'PUBLISH'::text, 'UNPUBLISH'::text, 'RESOLVE'::text, 'ARCHIVE'::text, 'ASSIGN'::text, 'GRANT'::text, 'REVOKE'::text, 'VERIFY'::text, 'CANCEL'::text, 'REOPEN'::text]))),
    CONSTRAINT workspace_history_module_key_check CHECK ((module_key = ANY (ARRAY['claims'::text, 'withdrawals'::text, 'benefits'::text, 'his-claims'::text, 'events'::text, 'event-bookings'::text, 'event-attendance'::text, 'complaints'::text, 'benefit-rules'::text, 'broadcasts'::text, 'broadcast-providers'::text, 'cms'::text, 'global-settings'::text, 'user-permissions'::text, 'activity'::text]))),
    CONSTRAINT workspace_history_new_value_check CHECK (((new_value IS NULL) OR (jsonb_typeof(new_value) = 'object'::text))),
    CONSTRAINT workspace_history_old_value_check CHECK (((old_value IS NULL) OR (jsonb_typeof(old_value) = 'object'::text))),
    CONSTRAINT workspace_history_reason_check CHECK (((reason IS NULL) OR (length(reason) <= 500)))
);


ALTER TABLE public.workspace_history OWNER TO ghhf_owner;

--
-- Name: workspace_history_id_seq; Type: SEQUENCE; Schema: public; Owner: ghhf_owner
--

CREATE SEQUENCE public.workspace_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.workspace_history_id_seq OWNER TO ghhf_owner;

--
-- Name: workspace_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: ghhf_owner
--

ALTER SEQUENCE public.workspace_history_id_seq OWNED BY public.workspace_history.id;


--
-- Name: workspace_private_evidence; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.workspace_private_evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    record_id uuid NOT NULL,
    module_key text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    sha256 text NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_private_evidence_file_data_check CHECK (((octet_length(file_data) >= 1) AND (octet_length(file_data) <= 5242880))),
    CONSTRAINT workspace_private_evidence_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'application/pdf'::text]))),
    CONSTRAINT workspace_private_evidence_module_key_check CHECK ((module_key = ANY (ARRAY['claims'::text, 'complaints'::text]))),
    CONSTRAINT workspace_private_evidence_original_name_check CHECK (((length(btrim(original_name)) >= 1) AND (length(btrim(original_name)) <= 255))),
    CONSTRAINT workspace_private_evidence_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))
);


ALTER TABLE public.workspace_private_evidence OWNER TO ghhf_owner;

--
-- Name: yojana_allocations; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_allocations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    financial_transaction_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT yojana_allocations_amount_check CHECK ((amount > (0)::numeric))
);


ALTER TABLE public.yojana_allocations OWNER TO ghhf_owner;

--
-- Name: yojana_application_documents; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_application_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_id uuid NOT NULL,
    requirement text NOT NULL,
    mime_type text NOT NULL,
    file_data bytea NOT NULL,
    file_digest text NOT NULL,
    uploaded_by uuid NOT NULL,
    verified_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    removed_at timestamp with time zone
);


ALTER TABLE public.yojana_application_documents OWNER TO ghhf_owner;

--
-- Name: yojana_applications; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scheme_id uuid NOT NULL,
    configuration_version text NOT NULL,
    applicant_id uuid NOT NULL,
    beneficiary_id uuid,
    relationship text NOT NULL,
    submitted_by uuid NOT NULL,
    submitted_role text NOT NULL,
    assigned_agent_id uuid,
    parent_agent_id uuid,
    activated_on date,
    submitted_on date,
    planned_marriage date,
    groom_birth_date date,
    marriage_on date,
    benefit_amount numeric(14,2),
    status text DEFAULT 'DRAFT'::text NOT NULL,
    verified_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    declaration_at timestamp with time zone,
    previous_application_id uuid,
    supplemental_snapshot jsonb,
    form_details jsonb,
    private_bank_details jsonb,
    beneficiary_proposal jsonb,
    CONSTRAINT yojana_applications_benefit_amount_check CHECK ((benefit_amount > (0)::numeric)),
    CONSTRAINT yojana_applications_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING_AGENT'::text, 'PENDING_ADMIN'::text, 'CORRECTION_REQUIRED'::text, 'AWAITING_MARRIAGE'::text, 'PENDING_FINAL_VERIFICATION'::text, 'VERIFIED'::text, 'APPROVED'::text, 'REJECTED'::text, 'CANCELLED'::text]))),
    CONSTRAINT yojana_approved_verification_required CHECK (((status <> 'APPROVED'::text) OR ((beneficiary_id IS NOT NULL) AND (activated_on IS NOT NULL)))),
    CONSTRAINT yojana_beneficiary_identity_or_proposal CHECK (((beneficiary_id IS NOT NULL) OR ((beneficiary_proposal IS NOT NULL) AND (jsonb_typeof(beneficiary_proposal) = 'object'::text))))
);


ALTER TABLE public.yojana_applications OWNER TO ghhf_owner;

--
-- Name: yojana_beneficiaries; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_beneficiaries (
    scheme_id uuid NOT NULL,
    user_id uuid NOT NULL,
    eligibility_data jsonb NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    review_reason text,
    CONSTRAINT yojana_beneficiaries_eligibility_data_check CHECK ((jsonb_typeof(eligibility_data) = 'object'::text)),
    CONSTRAINT yojana_beneficiaries_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'ELIGIBLE'::text, 'INELIGIBLE'::text, 'APPROVED'::text, 'REJECTED'::text])))
);


ALTER TABLE public.yojana_beneficiaries OWNER TO ghhf_owner;

--
-- Name: yojana_disbursements; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_disbursements (
    application_id uuid NOT NULL,
    approved_amount numeric(14,2) NOT NULL,
    status text DEFAULT 'PENDING_DISBURSEMENT'::text NOT NULL,
    paid_amount numeric(14,2),
    payment_method text,
    payment_reference text,
    paid_on date,
    evidence_id uuid,
    recorded_by uuid,
    verified_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT yojana_disbursements_approved_amount_check CHECK ((approved_amount > (0)::numeric))
);


ALTER TABLE public.yojana_disbursements OWNER TO ghhf_owner;

--
-- Name: yojana_membership_activation; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_membership_activation (
    user_id uuid NOT NULL,
    activated_on date NOT NULL,
    confirmed_by uuid NOT NULL,
    confirmed_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.yojana_membership_activation OWNER TO ghhf_owner;

--
-- Name: yojana_schemes; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_schemes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scheme_key text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    eligibility_config jsonb NOT NULL,
    starts_on date,
    ends_on date,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_by uuid NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    authorized_amount numeric(14,2),
    supplemental_policy jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT yojana_schemes_authorized_amount_check CHECK ((authorized_amount > (0)::numeric)),
    CONSTRAINT yojana_schemes_check CHECK (((ends_on IS NULL) OR (starts_on IS NULL) OR (ends_on >= starts_on))),
    CONSTRAINT yojana_schemes_check1 CHECK (((approved_by IS NULL) OR (approved_by <> created_by))),
    CONSTRAINT yojana_schemes_eligibility_config_check CHECK ((jsonb_typeof(eligibility_config) = 'object'::text)),
    CONSTRAINT yojana_schemes_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING'::text, 'APPROVED'::text, 'ACTIVE'::text, 'PAUSED'::text, 'COMPLETED'::text, 'CANCELLED'::text]))),
    CONSTRAINT yojana_schemes_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 200)))
);


ALTER TABLE public.yojana_schemes OWNER TO ghhf_owner;

--
-- Name: yojana_verified_people; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_verified_people (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    foundation_reference uuid NOT NULL,
    beneficiary_name text NOT NULL,
    birth_date date NOT NULL,
    verified_by uuid NOT NULL
);


ALTER TABLE public.yojana_verified_people OWNER TO ghhf_owner;

--
-- Name: yojana_verified_relationships; Type: TABLE; Schema: public; Owner: ghhf_owner
--

CREATE TABLE public.yojana_verified_relationships (
    beneficiary_id uuid NOT NULL,
    applicant_id uuid NOT NULL,
    relationship text NOT NULL,
    verified_by uuid NOT NULL,
    CONSTRAINT yojana_verified_relationships_relationship_check CHECK ((relationship = ANY (ARRAY['PARENT'::text, 'LEGAL_GUARDIAN'::text])))
);


ALTER TABLE public.yojana_verified_relationships OWNER TO ghhf_owner;

--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: broadcast_delivery_attempts id; Type: DEFAULT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_delivery_attempts ALTER COLUMN id SET DEFAULT nextval('public.broadcast_delivery_attempts_id_seq'::regclass);


--
-- Name: donation_broadcast_audit id; Type: DEFAULT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_broadcast_audit ALTER COLUMN id SET DEFAULT nextval('public.donation_broadcast_audit_id_seq'::regclass);


--
-- Name: his_claim_history id; Type: DEFAULT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_claim_history ALTER COLUMN id SET DEFAULT nextval('public.his_claim_history_id_seq'::regclass);


--
-- Name: registration_application_history id; Type: DEFAULT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_history ALTER COLUMN id SET DEFAULT nextval('public.registration_application_history_id_seq'::regclass);


--
-- Name: workspace_history id; Type: DEFAULT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_history ALTER COLUMN id SET DEFAULT nextval('public.workspace_history_id_seq'::regclass);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (singleton);


--
-- Name: audit audit_pkey; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.audit
    ADD CONSTRAINT audit_pkey PRIMARY KEY (id);


--
-- Name: audit audit_request_action_key; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.audit
    ADD CONSTRAINT audit_request_action_key UNIQUE (request, action);


--
-- Name: bank_revisions bank_revisions_pkey; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.bank_revisions
    ADD CONSTRAINT bank_revisions_pkey PRIMARY KEY (request, revision);


--
-- Name: journal_lines journal_lines_pkey; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journal_lines
    ADD CONSTRAINT journal_lines_pkey PRIMARY KEY (journal, side);


--
-- Name: journals journals_pkey; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_pkey PRIMARY KEY (id);


--
-- Name: journals journals_reference_key; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_reference_key UNIQUE (reference);


--
-- Name: journals journals_withdrawal_key; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_withdrawal_key UNIQUE (withdrawal);


--
-- Name: requests requests_pkey; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.requests
    ADD CONSTRAINT requests_pkey PRIMARY KEY (actor, key);


--
-- Name: requests requests_request_key; Type: CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.requests
    ADD CONSTRAINT requests_request_key UNIQUE (request);


--
-- Name: admin_backup_records admin_backup_records_file_name_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.admin_backup_records
    ADD CONSTRAINT admin_backup_records_file_name_key UNIQUE (file_name);


--
-- Name: admin_backup_records admin_backup_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.admin_backup_records
    ADD CONSTRAINT admin_backup_records_pkey PRIMARY KEY (id);


--
-- Name: admin_backup_records admin_backup_records_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.admin_backup_records
    ADD CONSTRAINT admin_backup_records_storage_path_key UNIQUE (storage_path);


--
-- Name: agent_account_config agent_account_config_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_account_config
    ADD CONSTRAINT agent_account_config_pkey PRIMARY KEY (id);


--
-- Name: agent_bank_details agent_bank_details_agent_user_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_bank_details
    ADD CONSTRAINT agent_bank_details_agent_user_id_key UNIQUE (agent_user_id);


--
-- Name: agent_bank_details agent_bank_details_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_bank_details
    ADD CONSTRAINT agent_bank_details_pkey PRIMARY KEY (id);


--
-- Name: agent_collection_photo_intake agent_collection_photo_intake_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_collection_photo_intake
    ADD CONSTRAINT agent_collection_photo_intake_pkey PRIMARY KEY (collection_id);


--
-- Name: agent_custody_records agent_custody_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_custody_records
    ADD CONSTRAINT agent_custody_records_pkey PRIMARY KEY (id);


--
-- Name: agent_deposit_allocations agent_deposit_allocations_deposit_id_custody_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_allocations
    ADD CONSTRAINT agent_deposit_allocations_deposit_id_custody_id_key UNIQUE (deposit_id, custody_id);


--
-- Name: agent_deposit_allocations agent_deposit_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_allocations
    ADD CONSTRAINT agent_deposit_allocations_pkey PRIMARY KEY (id);


--
-- Name: agent_deposit_evidence agent_deposit_evidence_deposit_id_sha256_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_evidence
    ADD CONSTRAINT agent_deposit_evidence_deposit_id_sha256_key UNIQUE (deposit_id, sha256);


--
-- Name: agent_deposit_evidence agent_deposit_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_evidence
    ADD CONSTRAINT agent_deposit_evidence_pkey PRIMARY KEY (id);


--
-- Name: agent_deposits agent_deposits_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposits
    ADD CONSTRAINT agent_deposits_pkey PRIMARY KEY (id);


--
-- Name: agent_documents agent_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_documents
    ADD CONSTRAINT agent_documents_pkey PRIMARY KEY (id);


--
-- Name: agent_fund_accounts agent_fund_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_accounts
    ADD CONSTRAINT agent_fund_accounts_pkey PRIMARY KEY (agent_id);


--
-- Name: agent_fund_reconciliations agent_fund_reconciliations_agent_id_period_start_period_end_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_reconciliations
    ADD CONSTRAINT agent_fund_reconciliations_agent_id_period_start_period_end_key UNIQUE (agent_id, period_start, period_end);


--
-- Name: agent_fund_reconciliations agent_fund_reconciliations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_reconciliations
    ADD CONSTRAINT agent_fund_reconciliations_pkey PRIMARY KEY (id);


--
-- Name: agent_fund_transactions agent_fund_transactions_agent_id_reference_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_transactions
    ADD CONSTRAINT agent_fund_transactions_agent_id_reference_key UNIQUE (agent_id, reference);


--
-- Name: agent_fund_transactions agent_fund_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_transactions
    ADD CONSTRAINT agent_fund_transactions_pkey PRIMARY KEY (id);


--
-- Name: agent_level_history agent_level_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_level_history
    ADD CONSTRAINT agent_level_history_pkey PRIMARY KEY (id);


--
-- Name: agent_levels agent_levels_code_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_levels
    ADD CONSTRAINT agent_levels_code_key UNIQUE (code);


--
-- Name: agent_levels agent_levels_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_levels
    ADD CONSTRAINT agent_levels_pkey PRIMARY KEY (id);


--
-- Name: agent_levels agent_levels_rank_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_levels
    ADD CONSTRAINT agent_levels_rank_key UNIQUE (rank);


--
-- Name: agent_profiles agent_profiles_agent_number_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_profiles
    ADD CONSTRAINT agent_profiles_agent_number_key UNIQUE (agent_number);


--
-- Name: agent_profiles agent_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_profiles
    ADD CONSTRAINT agent_profiles_pkey PRIMARY KEY (user_id);


--
-- Name: areas areas_code_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_code_key UNIQUE (code);


--
-- Name: areas areas_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: benefit_evidence benefit_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.benefit_evidence
    ADD CONSTRAINT benefit_evidence_pkey PRIMARY KEY (id);


--
-- Name: broadcast_deliveries broadcast_deliveries_job_id_user_id_channel_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_deliveries
    ADD CONSTRAINT broadcast_deliveries_job_id_user_id_channel_key UNIQUE (job_id, user_id, channel);


--
-- Name: broadcast_deliveries broadcast_deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_deliveries
    ADD CONSTRAINT broadcast_deliveries_pkey PRIMARY KEY (id);


--
-- Name: broadcast_delivery_attempts broadcast_delivery_attempts_delivery_id_attempt_no_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_delivery_attempts
    ADD CONSTRAINT broadcast_delivery_attempts_delivery_id_attempt_no_key UNIQUE (delivery_id, attempt_no);


--
-- Name: broadcast_delivery_attempts broadcast_delivery_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_delivery_attempts
    ADD CONSTRAINT broadcast_delivery_attempts_pkey PRIMARY KEY (id);


--
-- Name: broadcast_jobs broadcast_jobs_campaign_id_channel_scheduled_at_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_jobs
    ADD CONSTRAINT broadcast_jobs_campaign_id_channel_scheduled_at_key UNIQUE (campaign_id, channel, scheduled_at);


--
-- Name: broadcast_jobs broadcast_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_jobs
    ADD CONSTRAINT broadcast_jobs_pkey PRIMARY KEY (id);


--
-- Name: broadcast_message_templates broadcast_message_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_message_templates
    ADD CONSTRAINT broadcast_message_templates_pkey PRIMARY KEY (id);


--
-- Name: broadcast_message_templates broadcast_message_templates_template_key_version_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_message_templates
    ADD CONSTRAINT broadcast_message_templates_template_key_version_key UNIQUE (template_key, version);


--
-- Name: broadcast_settings broadcast_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_settings
    ADD CONSTRAINT broadcast_settings_pkey PRIMARY KEY (setting_key);


--
-- Name: campaign_classification_history campaign_classification_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_classification_history
    ADD CONSTRAINT campaign_classification_history_pkey PRIMARY KEY (campaign_id);


--
-- Name: campaign_popup_history campaign_popup_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_popup_history
    ADD CONSTRAINT campaign_popup_history_pkey PRIMARY KEY (campaign_id, user_id);


--
-- Name: campaign_recipients campaign_recipients_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_recipients
    ADD CONSTRAINT campaign_recipients_pkey PRIMARY KEY (campaign_id, user_id);


--
-- Name: collection_payer_photos collection_payer_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_payer_photos
    ADD CONSTRAINT collection_payer_photos_pkey PRIMARY KEY (collection_id);


--
-- Name: collection_records collection_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_records
    ADD CONSTRAINT collection_records_pkey PRIMARY KEY (id);


--
-- Name: death_claim_documents death_claim_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claim_documents
    ADD CONSTRAINT death_claim_documents_pkey PRIMARY KEY (id);


--
-- Name: death_claim_history death_claim_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claim_history
    ADD CONSTRAINT death_claim_history_pkey PRIMARY KEY (id);


--
-- Name: death_claims death_claims_application_reference_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_application_reference_key UNIQUE (application_reference);


--
-- Name: death_claims death_claims_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_pkey PRIMARY KEY (id);


--
-- Name: death_verification_records death_verification_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_verification_records
    ADD CONSTRAINT death_verification_records_pkey PRIMARY KEY (id);


--
-- Name: designations designations_name_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.designations
    ADD CONSTRAINT designations_name_key UNIQUE (name);


--
-- Name: designations designations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.designations
    ADD CONSTRAINT designations_pkey PRIMARY KEY (id);


--
-- Name: document_templates document_templates_document_type_version_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.document_templates
    ADD CONSTRAINT document_templates_document_type_version_key UNIQUE (document_type, version);


--
-- Name: document_templates document_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.document_templates
    ADD CONSTRAINT document_templates_pkey PRIMARY KEY (id);


--
-- Name: donation_broadcast_audit donation_broadcast_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_broadcast_audit
    ADD CONSTRAINT donation_broadcast_audit_pkey PRIMARY KEY (id);


--
-- Name: donation_campaigns donation_campaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_campaigns
    ADD CONSTRAINT donation_campaigns_pkey PRIMARY KEY (id);


--
-- Name: donation_campaigns donation_campaigns_request_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_campaigns
    ADD CONSTRAINT donation_campaigns_request_id_key UNIQUE (request_id);


--
-- Name: donation_records donation_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_records
    ADD CONSTRAINT donation_records_pkey PRIMARY KEY (id);


--
-- Name: donation_request_files donation_request_files_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_request_files
    ADD CONSTRAINT donation_request_files_pkey PRIMARY KEY (id);


--
-- Name: donation_request_files donation_request_files_request_id_sha256_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_request_files
    ADD CONSTRAINT donation_request_files_request_id_sha256_key UNIQUE (request_id, sha256);


--
-- Name: donation_requests donation_requests_campaign_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_requests
    ADD CONSTRAINT donation_requests_campaign_id_key UNIQUE (campaign_id);


--
-- Name: donation_requests donation_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_requests
    ADD CONSTRAINT donation_requests_pkey PRIMARY KEY (id);


--
-- Name: employee_attendance_evidence employee_attendance_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance_evidence
    ADD CONSTRAINT employee_attendance_evidence_pkey PRIMARY KEY (id);


--
-- Name: employee_attendance_history employee_attendance_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance_history
    ADD CONSTRAINT employee_attendance_history_pkey PRIMARY KEY (id);


--
-- Name: employee_attendance employee_attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance
    ADD CONSTRAINT employee_attendance_pkey PRIMARY KEY (id);


--
-- Name: employee_attendance employee_attendance_user_date_unique; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance
    ADD CONSTRAINT employee_attendance_user_date_unique UNIQUE (user_id, attendance_date);


--
-- Name: employee_departments employee_departments_code_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_departments
    ADD CONSTRAINT employee_departments_code_key UNIQUE (code);


--
-- Name: employee_departments employee_departments_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_departments
    ADD CONSTRAINT employee_departments_pkey PRIMARY KEY (id);


--
-- Name: employee_document_versions employee_document_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_document_versions
    ADD CONSTRAINT employee_document_versions_pkey PRIMARY KEY (id);


--
-- Name: employee_documents employee_documents_document_reference_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_document_reference_key UNIQUE (document_reference);


--
-- Name: employee_documents employee_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_pkey PRIMARY KEY (id);


--
-- Name: employee_field_locations employee_field_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_field_locations
    ADD CONSTRAINT employee_field_locations_pkey PRIMARY KEY (id);


--
-- Name: employee_incentive_records employee_incentive_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_records
    ADD CONSTRAINT employee_incentive_records_pkey PRIMARY KEY (id);


--
-- Name: employee_incentive_rules employee_incentive_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_rules
    ADD CONSTRAINT employee_incentive_rules_pkey PRIMARY KEY (id);


--
-- Name: employee_leave_allocations employee_leave_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_allocations
    ADD CONSTRAINT employee_leave_allocations_pkey PRIMARY KEY (request_id, period);


--
-- Name: employee_leave_balances employee_leave_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_balances
    ADD CONSTRAINT employee_leave_balances_pkey PRIMARY KEY (id);


--
-- Name: employee_leave_balances employee_leave_balances_unique; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_balances
    ADD CONSTRAINT employee_leave_balances_unique UNIQUE (employee_id, leave_type_id, leave_period);


--
-- Name: employee_leave_policies employee_leave_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_policies
    ADD CONSTRAINT employee_leave_policies_pkey PRIMARY KEY (id);


--
-- Name: employee_leave_requests employee_leave_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_requests
    ADD CONSTRAINT employee_leave_requests_pkey PRIMARY KEY (id);


--
-- Name: employee_leave_types employee_leave_types_code_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_types
    ADD CONSTRAINT employee_leave_types_code_key UNIQUE (code);


--
-- Name: employee_leave_types employee_leave_types_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_types
    ADD CONSTRAINT employee_leave_types_pkey PRIMARY KEY (id);


--
-- Name: employee_office_locations employee_office_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_office_locations
    ADD CONSTRAINT employee_office_locations_pkey PRIMARY KEY (id);


--
-- Name: employee_profiles employee_profiles_employee_number_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_profiles
    ADD CONSTRAINT employee_profiles_employee_number_key UNIQUE (employee_number);


--
-- Name: employee_profiles employee_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_profiles
    ADD CONSTRAINT employee_profiles_pkey PRIMARY KEY (user_id);


--
-- Name: employee_salary_components employee_salary_components_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_components
    ADD CONSTRAINT employee_salary_components_pkey PRIMARY KEY (id);


--
-- Name: employee_salary_history employee_salary_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_history
    ADD CONSTRAINT employee_salary_history_pkey PRIMARY KEY (id);


--
-- Name: employee_salary_records employee_salary_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_records
    ADD CONSTRAINT employee_salary_records_pkey PRIMARY KEY (id);


--
-- Name: employee_salary_records employee_salary_records_unique; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_records
    ADD CONSTRAINT employee_salary_records_unique UNIQUE (employee_id, salary_month);


--
-- Name: employee_task_assignments employee_task_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_assignments
    ADD CONSTRAINT employee_task_assignments_pkey PRIMARY KEY (id);


--
-- Name: employee_task_updates employee_task_updates_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_updates
    ADD CONSTRAINT employee_task_updates_pkey PRIMARY KEY (id);


--
-- Name: employee_tasks employee_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_tasks
    ADD CONSTRAINT employee_tasks_pkey PRIMARY KEY (id);


--
-- Name: employee_work_report_evidence employee_work_report_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_report_evidence
    ADD CONSTRAINT employee_work_report_evidence_pkey PRIMARY KEY (report_id);


--
-- Name: employee_work_reports employee_work_reports_date_unique; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_reports
    ADD CONSTRAINT employee_work_reports_date_unique UNIQUE (employee_id, report_date);


--
-- Name: employee_work_reports employee_work_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_reports
    ADD CONSTRAINT employee_work_reports_pkey PRIMARY KEY (id);


--
-- Name: employee_work_schedules employee_work_schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_schedules
    ADD CONSTRAINT employee_work_schedules_pkey PRIMARY KEY (id);


--
-- Name: fc_change fc_change_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_change
    ADD CONSTRAINT fc_change_pkey PRIMARY KEY (seq);


--
-- Name: fc_gate fc_gate_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_gate
    ADD CONSTRAINT fc_gate_pkey PRIMARY KEY (singleton);


--
-- Name: fc_identity fc_identity_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_identity
    ADD CONSTRAINT fc_identity_pkey PRIMARY KEY (uid);


--
-- Name: fc_member fc_member_audit_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_member
    ADD CONSTRAINT fc_member_audit_id_key UNIQUE (audit_id);


--
-- Name: fc_member fc_member_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_member
    ADD CONSTRAINT fc_member_pkey PRIMARY KEY (member);


--
-- Name: fc_member fc_member_sponsor_rank_no_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_member
    ADD CONSTRAINT fc_member_sponsor_rank_no_key UNIQUE (sponsor, rank_no);


--
-- Name: fc_origin fc_origin_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_origin
    ADD CONSTRAINT fc_origin_pkey PRIMARY KEY (member);


--
-- Name: fc_outcome fc_outcome_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_outcome
    ADD CONSTRAINT fc_outcome_pkey PRIMARY KEY (collection);


--
-- Name: fc_parent fc_parent_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_parent
    ADD CONSTRAINT fc_parent_pkey PRIMARY KEY (uid, at_time);


--
-- Name: fc_private_document fc_private_document_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_private_document
    ADD CONSTRAINT fc_private_document_pkey PRIMARY KEY (document_id);


--
-- Name: fc_registration fc_registration_collection_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_registration
    ADD CONSTRAINT fc_registration_collection_key UNIQUE (collection);


--
-- Name: fc_registration fc_registration_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_registration
    ADD CONSTRAINT fc_registration_pkey PRIMARY KEY (member);


--
-- Name: fc_reversal fc_reversal_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_reversal
    ADD CONSTRAINT fc_reversal_pkey PRIMARY KEY (collection);


--
-- Name: fc_withdraw_key fc_withdraw_key_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_withdraw_key
    ADD CONSTRAINT fc_withdraw_key_pkey PRIMARY KEY (owner_id, nonce);


--
-- Name: fc_withdraw_key fc_withdraw_key_request_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_withdraw_key
    ADD CONSTRAINT fc_withdraw_key_request_id_key UNIQUE (request_id);


--
-- Name: feature_flags feature_flags_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.feature_flags
    ADD CONSTRAINT feature_flags_pkey PRIMARY KEY (code);


--
-- Name: financial_account_mappings financial_account_mappings_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_account_mappings
    ADD CONSTRAINT financial_account_mappings_pkey PRIMARY KEY (id);


--
-- Name: financial_account_mappings financial_account_mappings_record_type_category_payment_met_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_account_mappings
    ADD CONSTRAINT financial_account_mappings_record_type_category_payment_met_key UNIQUE (record_type, category, payment_method);


--
-- Name: financial_accounts financial_accounts_code_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_accounts
    ADD CONSTRAINT financial_accounts_code_key UNIQUE (code);


--
-- Name: financial_accounts financial_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_accounts
    ADD CONSTRAINT financial_accounts_pkey PRIMARY KEY (id);


--
-- Name: financial_collections financial_collections_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_pkey PRIMARY KEY (id);


--
-- Name: financial_collections financial_collections_reference_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_reference_key UNIQUE (reference);


--
-- Name: financial_donations financial_donations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_pkey PRIMARY KEY (id);


--
-- Name: financial_donations financial_donations_reference_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_reference_key UNIQUE (reference);


--
-- Name: financial_evidence financial_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_evidence
    ADD CONSTRAINT financial_evidence_pkey PRIMARY KEY (id);


--
-- Name: financial_idempotency financial_idempotency_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_idempotency
    ADD CONSTRAINT financial_idempotency_pkey PRIMARY KEY (actor_id, idempotency_key);


--
-- Name: financial_journal_lines financial_journal_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journal_lines
    ADD CONSTRAINT financial_journal_lines_pkey PRIMARY KEY (id);


--
-- Name: financial_journals financial_journals_journal_identifier_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journals
    ADD CONSTRAINT financial_journals_journal_identifier_key UNIQUE (journal_identifier);


--
-- Name: financial_journals financial_journals_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journals
    ADD CONSTRAINT financial_journals_pkey PRIMARY KEY (id);


--
-- Name: financial_payment_methods financial_payment_methods_code_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_payment_methods
    ADD CONSTRAINT financial_payment_methods_code_key UNIQUE (code);


--
-- Name: financial_payment_methods financial_payment_methods_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_payment_methods
    ADD CONSTRAINT financial_payment_methods_pkey PRIMARY KEY (id);


--
-- Name: financial_receipts financial_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_receipts
    ADD CONSTRAINT financial_receipts_pkey PRIMARY KEY (id);


--
-- Name: financial_receipts financial_receipts_receipt_number_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_receipts
    ADD CONSTRAINT financial_receipts_receipt_number_key UNIQUE (receipt_number);


--
-- Name: financial_receipts financial_receipts_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_receipts
    ADD CONSTRAINT financial_receipts_transaction_id_key UNIQUE (transaction_id);


--
-- Name: financial_reconciliation_items financial_reconciliation_items_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reconciliation_items
    ADD CONSTRAINT financial_reconciliation_items_pkey PRIMARY KEY (id);


--
-- Name: financial_reconciliations financial_reconciliations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reconciliations
    ADD CONSTRAINT financial_reconciliations_pkey PRIMARY KEY (id);


--
-- Name: financial_reference_registry financial_reference_registry_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reference_registry
    ADD CONSTRAINT financial_reference_registry_pkey PRIMARY KEY (namespace, method, reference);


--
-- Name: financial_reference_registry financial_reference_registry_source_table_source_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reference_registry
    ADD CONSTRAINT financial_reference_registry_source_table_source_id_key UNIQUE (source_table, source_id);


--
-- Name: financial_review_history financial_review_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_review_history
    ADD CONSTRAINT financial_review_history_pkey PRIMARY KEY (id);


--
-- Name: financial_settings financial_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_settings
    ADD CONSTRAINT financial_settings_pkey PRIMARY KEY (id);


--
-- Name: financial_transactions financial_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_pkey PRIMARY KEY (id);


--
-- Name: financial_transactions financial_transactions_transaction_identifier_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_transaction_identifier_key UNIQUE (transaction_identifier);


--
-- Name: his_benefit_claims his_benefit_claims_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_claims
    ADD CONSTRAINT his_benefit_claims_pkey PRIMARY KEY (id);


--
-- Name: his_benefit_rules his_benefit_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_rules
    ADD CONSTRAINT his_benefit_rules_pkey PRIMARY KEY (id);


--
-- Name: his_benefit_rules his_benefit_rules_rule_key_version_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_rules
    ADD CONSTRAINT his_benefit_rules_rule_key_version_key UNIQUE (rule_key, version);


--
-- Name: his_claim_history his_claim_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_claim_history
    ADD CONSTRAINT his_claim_history_pkey PRIMARY KEY (id);


--
-- Name: identity_card_templates identity_card_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_card_templates
    ADD CONSTRAINT identity_card_templates_pkey PRIMARY KEY (version);


--
-- Name: identity_cards identity_cards_owner_id_version_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_cards
    ADD CONSTRAINT identity_cards_owner_id_version_key UNIQUE (owner_id, version);


--
-- Name: identity_cards identity_cards_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_cards
    ADD CONSTRAINT identity_cards_pkey PRIMARY KEY (id);


--
-- Name: identity_cards identity_cards_verification_key_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_cards
    ADD CONSTRAINT identity_cards_verification_key_key UNIQUE (verification_key);


--
-- Name: in_app_notifications in_app_notifications_delivery_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.in_app_notifications
    ADD CONSTRAINT in_app_notifications_delivery_id_key UNIQUE (delivery_id);


--
-- Name: in_app_notifications in_app_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.in_app_notifications
    ADD CONSTRAINT in_app_notifications_pkey PRIMARY KEY (id);


--
-- Name: incentive_calculation_previews incentive_calculation_previews_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_previews
    ADD CONSTRAINT incentive_calculation_previews_pkey PRIMARY KEY (id);


--
-- Name: incentive_calculation_queue incentive_calculation_queue_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_queue
    ADD CONSTRAINT incentive_calculation_queue_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: incentive_calculation_queue incentive_calculation_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_queue
    ADD CONSTRAINT incentive_calculation_queue_pkey PRIMARY KEY (id);


--
-- Name: incentive_ledger incentive_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_ledger
    ADD CONSTRAINT incentive_ledger_pkey PRIMARY KEY (id);


--
-- Name: incentive_rule_versions incentive_rule_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rule_versions
    ADD CONSTRAINT incentive_rule_versions_pkey PRIMARY KEY (id);


--
-- Name: incentive_rules incentive_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rules
    ADD CONSTRAINT incentive_rules_pkey PRIMARY KEY (version);


--
-- Name: incentive_wallets incentive_wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_wallets
    ADD CONSTRAINT incentive_wallets_pkey PRIMARY KEY (user_id);


--
-- Name: internal_broadcast_control internal_broadcast_control_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.internal_broadcast_control
    ADD CONSTRAINT internal_broadcast_control_pkey PRIMARY KEY (id);


--
-- Name: local_release_migrations local_release_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.local_release_migrations
    ADD CONSTRAINT local_release_migrations_pkey PRIMARY KEY (version);


--
-- Name: member_kyc_documents member_kyc_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_kyc_documents
    ADD CONSTRAINT member_kyc_documents_pkey PRIMARY KEY (id);


--
-- Name: member_kyc_documents member_kyc_documents_user_id_document_type_sha256_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_kyc_documents
    ADD CONSTRAINT member_kyc_documents_user_id_document_type_sha256_key UNIQUE (user_id, document_type, sha256);


--
-- Name: member_profiles member_profiles_membership_number_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_profiles
    ADD CONSTRAINT member_profiles_membership_number_key UNIQUE (membership_number);


--
-- Name: member_profiles member_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_profiles
    ADD CONSTRAINT member_profiles_pkey PRIMARY KEY (id);


--
-- Name: member_profiles member_profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_profiles
    ADD CONSTRAINT member_profiles_user_id_key UNIQUE (user_id);


--
-- Name: member_verifications member_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_verifications
    ADD CONSTRAINT member_verifications_pkey PRIMARY KEY (user_id);


--
-- Name: notification_consents notification_consents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.notification_consents
    ADD CONSTRAINT notification_consents_pkey PRIMARY KEY (user_id, channel);


--
-- Name: payment_evidence payment_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.payment_evidence
    ADD CONSTRAINT payment_evidence_pkey PRIMARY KEY (id);


--
-- Name: permission_history permission_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.permission_history
    ADD CONSTRAINT permission_history_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (code);


--
-- Name: qa_fixture_provenance qa_fixture_provenance_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.qa_fixture_provenance
    ADD CONSTRAINT qa_fixture_provenance_pkey PRIMARY KEY (entity, record_id);


--
-- Name: registration_application_documents registration_application_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_documents
    ADD CONSTRAINT registration_application_documents_pkey PRIMARY KEY (id);


--
-- Name: registration_application_history registration_application_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_history
    ADD CONSTRAINT registration_application_history_pkey PRIMARY KEY (id);


--
-- Name: registration_applications registration_applications_application_ref_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_applications
    ADD CONSTRAINT registration_applications_application_ref_key UNIQUE (application_ref);


--
-- Name: registration_applications registration_applications_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_applications
    ADD CONSTRAINT registration_applications_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: registration_applications registration_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_applications
    ADD CONSTRAINT registration_applications_pkey PRIMARY KEY (id);


--
-- Name: registration_applications registration_applications_user_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_applications
    ADD CONSTRAINT registration_applications_user_id_key UNIQUE (user_id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (code);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: user_permissions user_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_pkey PRIMARY KEY (user_id, permission_code);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: withdrawal_audit_log withdrawal_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_audit_log
    ADD CONSTRAINT withdrawal_audit_log_pkey PRIMARY KEY (id);


--
-- Name: withdrawal_documents withdrawal_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_documents
    ADD CONSTRAINT withdrawal_documents_pkey PRIMARY KEY (id);


--
-- Name: withdrawal_requests withdrawal_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_pkey PRIMARY KEY (id);


--
-- Name: workspace_closure_policies workspace_closure_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_closure_policies
    ADD CONSTRAINT workspace_closure_policies_pkey PRIMARY KEY (policy_key);


--
-- Name: workspace_history workspace_history_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_history
    ADD CONSTRAINT workspace_history_pkey PRIMARY KEY (id);


--
-- Name: workspace_media workspace_media_module_key_sha256_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_media
    ADD CONSTRAINT workspace_media_module_key_sha256_key UNIQUE (module_key, sha256);


--
-- Name: workspace_media workspace_media_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_media
    ADD CONSTRAINT workspace_media_pkey PRIMARY KEY (id);


--
-- Name: workspace_private_evidence workspace_private_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_private_evidence
    ADD CONSTRAINT workspace_private_evidence_pkey PRIMARY KEY (id);


--
-- Name: workspace_private_evidence workspace_private_evidence_record_id_sha256_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_private_evidence
    ADD CONSTRAINT workspace_private_evidence_record_id_sha256_key UNIQUE (record_id, sha256);


--
-- Name: workspace_records workspace_records_id_module_key_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_records
    ADD CONSTRAINT workspace_records_id_module_key_key UNIQUE (id, module_key);


--
-- Name: workspace_records workspace_records_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_records
    ADD CONSTRAINT workspace_records_pkey PRIMARY KEY (id);


--
-- Name: yojana_allocations yojana_allocations_campaign_id_financial_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_allocations
    ADD CONSTRAINT yojana_allocations_campaign_id_financial_transaction_id_key UNIQUE (campaign_id, financial_transaction_id);


--
-- Name: yojana_allocations yojana_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_allocations
    ADD CONSTRAINT yojana_allocations_pkey PRIMARY KEY (id);


--
-- Name: yojana_application_documents yojana_application_documents_application_id_file_digest_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_application_documents
    ADD CONSTRAINT yojana_application_documents_application_id_file_digest_key UNIQUE (application_id, file_digest);


--
-- Name: yojana_application_documents yojana_application_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_application_documents
    ADD CONSTRAINT yojana_application_documents_pkey PRIMARY KEY (id);


--
-- Name: yojana_applications yojana_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_pkey PRIMARY KEY (id);


--
-- Name: yojana_beneficiaries yojana_beneficiaries_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_beneficiaries
    ADD CONSTRAINT yojana_beneficiaries_pkey PRIMARY KEY (scheme_id, user_id);


--
-- Name: yojana_campaigns yojana_campaigns_campaign_key_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_campaign_key_key UNIQUE (campaign_key);


--
-- Name: yojana_campaigns yojana_campaigns_donation_campaign_id_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_donation_campaign_id_key UNIQUE (donation_campaign_id);


--
-- Name: yojana_campaigns yojana_campaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_pkey PRIMARY KEY (id);


--
-- Name: yojana_disbursements yojana_disbursements_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_disbursements
    ADD CONSTRAINT yojana_disbursements_pkey PRIMARY KEY (application_id);


--
-- Name: yojana_membership_activation yojana_membership_activation_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_membership_activation
    ADD CONSTRAINT yojana_membership_activation_pkey PRIMARY KEY (user_id);


--
-- Name: yojana_schemes yojana_schemes_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_schemes
    ADD CONSTRAINT yojana_schemes_pkey PRIMARY KEY (id);


--
-- Name: yojana_schemes yojana_schemes_scheme_key_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_schemes
    ADD CONSTRAINT yojana_schemes_scheme_key_key UNIQUE (scheme_key);


--
-- Name: yojana_verified_people yojana_verified_people_foundation_reference_key; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_people
    ADD CONSTRAINT yojana_verified_people_foundation_reference_key UNIQUE (foundation_reference);


--
-- Name: yojana_verified_people yojana_verified_people_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_people
    ADD CONSTRAINT yojana_verified_people_pkey PRIMARY KEY (id);


--
-- Name: yojana_verified_relationships yojana_verified_relationships_pkey; Type: CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_relationships
    ADD CONSTRAINT yojana_verified_relationships_pkey PRIMARY KEY (beneficiary_id, applicant_id);


--
-- Name: admin_backup_created_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX admin_backup_created_idx ON public.admin_backup_records USING btree (created_at DESC);


--
-- Name: agent_area_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_area_idx ON public.agent_profiles USING btree (area_id);


--
-- Name: agent_custody_agent_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_custody_agent_status_idx ON public.agent_custody_records USING btree (agent_id, status);


--
-- Name: agent_deposit_agent_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_deposit_agent_status_idx ON public.agent_deposits USING btree (agent_id, status);


--
-- Name: agent_deposit_allocations_custody_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_deposit_allocations_custody_idx ON public.agent_deposit_allocations USING btree (custody_id);


--
-- Name: agent_deposit_allocations_deposit_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_deposit_allocations_deposit_idx ON public.agent_deposit_allocations USING btree (deposit_id);


--
-- Name: agent_documents_agent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_documents_agent_idx ON public.agent_documents USING btree (agent_user_id);


--
-- Name: agent_documents_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_documents_status_idx ON public.agent_documents USING btree (status);


--
-- Name: agent_documents_type_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_documents_type_idx ON public.agent_documents USING btree (document_type);


--
-- Name: agent_documents_validity_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_documents_validity_idx ON public.agent_documents USING btree (valid_from, valid_to);


--
-- Name: agent_fund_reconciliations_agent_date_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_fund_reconciliations_agent_date_idx ON public.agent_fund_reconciliations USING btree (agent_id, period_end DESC);


--
-- Name: agent_fund_transactions_agent_date_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_fund_transactions_agent_date_idx ON public.agent_fund_transactions USING btree (agent_id, occurred_at DESC);


--
-- Name: agent_fund_transactions_reconciliation_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_fund_transactions_reconciliation_idx ON public.agent_fund_transactions USING btree (reconciliation_id) WHERE (reconciliation_id IS NOT NULL);


--
-- Name: agent_level_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_level_idx ON public.agent_profiles USING btree (level_id);


--
-- Name: agent_parent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX agent_parent_idx ON public.agent_profiles USING btree (parent_agent_id);


--
-- Name: areas_parent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX areas_parent_idx ON public.areas USING btree (parent_id);


--
-- Name: benefit_evidence_beneficiary_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX benefit_evidence_beneficiary_idx ON public.benefit_evidence USING btree (scheme_id, beneficiary_id);


--
-- Name: benefit_evidence_claim_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX benefit_evidence_claim_idx ON public.benefit_evidence USING btree (claim_id);


--
-- Name: broadcast_deliveries_campaign_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX broadcast_deliveries_campaign_idx ON public.broadcast_deliveries USING btree (campaign_id, created_at DESC);


--
-- Name: broadcast_delivery_attempts_delivery_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX broadcast_delivery_attempts_delivery_idx ON public.broadcast_delivery_attempts USING btree (delivery_id, attempt_no);


--
-- Name: broadcast_jobs_due_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX broadcast_jobs_due_idx ON public.broadcast_jobs USING btree (status, scheduled_at);


--
-- Name: broadcast_template_one_active_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX broadcast_template_one_active_idx ON public.broadcast_message_templates USING btree (template_key, channel) WHERE (active = true);


--
-- Name: campaign_recipients_user_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX campaign_recipients_user_idx ON public.campaign_recipients USING btree (user_id, campaign_id);


--
-- Name: donation_campaigns_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX donation_campaigns_status_idx ON public.donation_campaigns USING btree (status, starts_at, ends_at);


--
-- Name: donation_requests_owner_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX donation_requests_owner_idx ON public.donation_requests USING btree (requester_id, created_at DESC);


--
-- Name: donation_requests_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX donation_requests_status_idx ON public.donation_requests USING btree (status, created_at DESC);


--
-- Name: fc_credit_once; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX fc_credit_once ON public.incentive_ledger USING btree (source_entity_id, wallet_user_id) WHERE ((source_entity_type = 'COLLECTION'::text) AND (calculation_rules_version = 2));


--
-- Name: fc_credit_once_v3; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX fc_credit_once_v3 ON public.incentive_ledger USING btree (source_entity_id, wallet_user_id) WHERE ((source_entity_type = 'COLLECTION'::text) AND (calculation_rules_version = 3));


--
-- Name: fc_credit_once_v4; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX fc_credit_once_v4 ON public.incentive_ledger USING btree (source_entity_id, ((calculation_basis ->> 'component'::text))) WHERE ((source_entity_type = 'COLLECTION'::text) AND (calculation_rules_version = 4));


--
-- Name: fc_one_settlement; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX fc_one_settlement ON public.incentive_ledger USING btree (source_entity_id) WHERE ((source_entity_type = 'WITHDRAWAL_REQUEST'::text) AND (entry_type = 'WITHDRAWAL_COMPLETION'::text));


--
-- Name: finance_deposit_once; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX finance_deposit_once ON public.financial_transactions USING btree (deposit_id) WHERE (deposit_id IS NOT NULL);


--
-- Name: financial_account_mappings_lookup_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_account_mappings_lookup_idx ON public.financial_account_mappings USING btree (record_type, category, payment_method, active);


--
-- Name: financial_collections_collector_date_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_collections_collector_date_idx ON public.financial_collections USING btree (collector_id, collected_at DESC);


--
-- Name: financial_collections_incentive_calc_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_collections_incentive_calc_idx ON public.financial_collections USING btree (incentive_calculated);


--
-- Name: financial_collections_incentive_class_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_collections_incentive_class_idx ON public.financial_collections USING btree (incentive_classification);


--
-- Name: financial_collections_status_date_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_collections_status_date_idx ON public.financial_collections USING btree (status, collected_at DESC);


--
-- Name: financial_donations_donor_date_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_donations_donor_date_idx ON public.financial_donations USING btree (donor_user_id, donated_at DESC);


--
-- Name: financial_donations_status_date_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_donations_status_date_idx ON public.financial_donations USING btree (status, donated_at DESC);


--
-- Name: financial_evidence_collection_digest_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX financial_evidence_collection_digest_idx ON public.financial_evidence USING btree (collection_id, sha256) WHERE (collection_id IS NOT NULL);


--
-- Name: financial_evidence_collection_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_evidence_collection_idx ON public.financial_evidence USING btree (collection_id) WHERE (collection_id IS NOT NULL);


--
-- Name: financial_evidence_donation_digest_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX financial_evidence_donation_digest_idx ON public.financial_evidence USING btree (donation_id, sha256) WHERE (donation_id IS NOT NULL);


--
-- Name: financial_evidence_donation_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_evidence_donation_idx ON public.financial_evidence USING btree (donation_id) WHERE (donation_id IS NOT NULL);


--
-- Name: financial_idempotency_created_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_idempotency_created_idx ON public.financial_idempotency USING btree (created_at);


--
-- Name: financial_journal_lines_account_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_journal_lines_account_idx ON public.financial_journal_lines USING btree (account_id, journal_id);


--
-- Name: financial_journals_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_journals_status_idx ON public.financial_journals USING btree (status, posting_date);


--
-- Name: financial_receipts_number_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_receipts_number_idx ON public.financial_receipts USING btree (receipt_number);


--
-- Name: financial_transactions_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX financial_transactions_status_idx ON public.financial_transactions USING btree (status, posted_at);


--
-- Name: his_rules_effective_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX his_rules_effective_idx ON public.his_benefit_rules USING btree (status, effective_from, effective_until);


--
-- Name: identity_card_audit_lookup; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX identity_card_audit_lookup ON public.audit_logs USING btree (entity_id, id DESC) WHERE ((entity_type)::text = 'identity_card'::text);


--
-- Name: identity_cards_one_issued; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX identity_cards_one_issued ON public.identity_cards USING btree (owner_id) WHERE (status = 'issued'::text);


--
-- Name: idx_death_claim_documents_claim; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_death_claim_documents_claim ON public.death_claim_documents USING btree (claim_id);


--
-- Name: idx_death_claim_history_claim; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_death_claim_history_claim ON public.death_claim_history USING btree (claim_id);


--
-- Name: idx_death_claims_deceased; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_death_claims_deceased ON public.death_claims USING btree (deceased_user_id);


--
-- Name: idx_death_claims_one_approved; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX idx_death_claims_one_approved ON public.death_claims USING btree (deceased_user_id) WHERE ((status = 'APPROVED'::text) AND (deceased_user_id IS NOT NULL));


--
-- Name: idx_death_claims_requester; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_death_claims_requester ON public.death_claims USING btree (requester_id);


--
-- Name: idx_death_claims_status; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_death_claims_status ON public.death_claims USING btree (status);


--
-- Name: idx_reg_app_docs_application; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_reg_app_docs_application ON public.registration_application_documents USING btree (application_id, document_type, created_at DESC);


--
-- Name: idx_reg_app_docs_staged_expiry; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_reg_app_docs_staged_expiry ON public.registration_application_documents USING btree (expires_at) WHERE (application_id IS NULL);


--
-- Name: idx_reg_app_history_app_created; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_reg_app_history_app_created ON public.registration_application_history USING btree (application_id, created_at DESC);


--
-- Name: idx_reg_apps_active_email; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX idx_reg_apps_active_email ON public.registration_applications USING btree (lower((email)::text)) WHERE (status <> 'REJECTED'::text);


--
-- Name: idx_reg_apps_active_mobile; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX idx_reg_apps_active_mobile ON public.registration_applications USING btree (mobile_number) WHERE (status <> 'REJECTED'::text);


--
-- Name: idx_reg_apps_type_status_created; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX idx_reg_apps_type_status_created ON public.registration_applications USING btree (application_type, status, created_at DESC);


--
-- Name: in_app_notifications_user_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX in_app_notifications_user_idx ON public.in_app_notifications USING btree (user_id, created_at DESC);


--
-- Name: incentive_calc_queue_calculating_for_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_calc_queue_calculating_for_idx ON public.incentive_calculation_queue USING btree (calculating_for_user_id);


--
-- Name: incentive_calc_queue_idempotency_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_calc_queue_idempotency_idx ON public.incentive_calculation_queue USING btree (idempotency_key);


--
-- Name: incentive_calc_queue_source_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_calc_queue_source_idx ON public.incentive_calculation_queue USING btree (source_user_id);


--
-- Name: incentive_calc_queue_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_calc_queue_status_idx ON public.incentive_calculation_queue USING btree (status);


--
-- Name: incentive_ledger_created_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_ledger_created_idx ON public.incentive_ledger USING btree (created_at DESC);


--
-- Name: incentive_ledger_related_member_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_ledger_related_member_idx ON public.incentive_ledger USING btree (related_member_id);


--
-- Name: incentive_ledger_related_sub_agent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_ledger_related_sub_agent_idx ON public.incentive_ledger USING btree (related_sub_agent_id);


--
-- Name: incentive_ledger_source_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_ledger_source_idx ON public.incentive_ledger USING btree (source_entity_type, source_entity_id);


--
-- Name: incentive_ledger_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_ledger_status_idx ON public.incentive_ledger USING btree (status);


--
-- Name: incentive_ledger_wallet_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX incentive_ledger_wallet_idx ON public.incentive_ledger USING btree (wallet_user_id);


--
-- Name: master18_reminder_success_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX master18_reminder_success_idx ON public.broadcast_deliveries USING btree (campaign_id, user_id, delivered_at DESC) WHERE (status = ANY (ARRAY['DELIVERED'::text, 'SIMULATED'::text]));


--
-- Name: master18_users_audience_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX master18_users_audience_idx ON public.users USING btree (role_code, id) WHERE active;


--
-- Name: member_kyc_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX member_kyc_status_idx ON public.member_kyc_documents USING btree (status);


--
-- Name: member_kyc_user_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX member_kyc_user_idx ON public.member_kyc_documents USING btree (user_id);


--
-- Name: member_profiles_number_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX member_profiles_number_idx ON public.member_profiles USING btree (membership_number);


--
-- Name: member_profiles_reg_incentive_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX member_profiles_reg_incentive_idx ON public.member_profiles USING btree (registration_incentive_calculated);


--
-- Name: member_profiles_registered_via_agent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX member_profiles_registered_via_agent_idx ON public.member_profiles USING btree (registered_via_agent_id);


--
-- Name: member_verification_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX member_verification_status_idx ON public.member_verifications USING btree (status);


--
-- Name: permission_history_user_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX permission_history_user_idx ON public.permission_history USING btree (user_id);


--
-- Name: sessions_user_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX sessions_user_idx ON public.sessions USING btree (user_id);


--
-- Name: users_email_unique; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX users_email_unique ON public.users USING btree (lower((email)::text));


--
-- Name: users_single_sub_admin_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX users_single_sub_admin_idx ON public.users USING btree (role_code) WHERE ((role_code)::text = 'SUB_ADMIN'::text);


--
-- Name: withdrawal_audit_request_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX withdrawal_audit_request_idx ON public.withdrawal_audit_log USING btree (withdrawal_request_id);


--
-- Name: withdrawal_documents_request_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX withdrawal_documents_request_idx ON public.withdrawal_documents USING btree (withdrawal_request_id);


--
-- Name: withdrawal_requests_created_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX withdrawal_requests_created_idx ON public.withdrawal_requests USING btree (created_at DESC);


--
-- Name: withdrawal_requests_parent_agent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX withdrawal_requests_parent_agent_idx ON public.withdrawal_requests USING btree (parent_agent_id);


--
-- Name: withdrawal_requests_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX withdrawal_requests_status_idx ON public.withdrawal_requests USING btree (status);


--
-- Name: withdrawal_requests_sub_agent_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX withdrawal_requests_sub_agent_idx ON public.withdrawal_requests USING btree (sub_agent_id);


--
-- Name: workspace_history_actor_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_history_actor_idx ON public.workspace_history USING btree (actor_id, created_at DESC);


--
-- Name: workspace_history_record_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_history_record_idx ON public.workspace_history USING btree (record_id, created_at, id);


--
-- Name: workspace_media_uploaded_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_media_uploaded_idx ON public.workspace_media USING btree (uploaded_by, created_at DESC);


--
-- Name: workspace_records_assignee_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_records_assignee_idx ON public.workspace_records USING btree (assigned_to, module_key, updated_at DESC) WHERE (assigned_to IS NOT NULL);


--
-- Name: workspace_records_module_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_records_module_status_idx ON public.workspace_records USING btree (module_key, status, updated_at DESC);


--
-- Name: workspace_records_module_updated_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_records_module_updated_idx ON public.workspace_records USING btree (module_key, updated_at DESC, id);


--
-- Name: workspace_records_owner_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_records_owner_idx ON public.workspace_records USING btree (owner, module_key, updated_at DESC);


--
-- Name: workspace_records_payload_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX workspace_records_payload_idx ON public.workspace_records USING gin (payload);


--
-- Name: yojana_campaigns_status_idx; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX yojana_campaigns_status_idx ON public.yojana_campaigns USING btree (status, starts_at, ends_at);


--
-- Name: yojana_document_revisions; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE INDEX yojana_document_revisions ON public.yojana_application_documents USING btree (application_id, requirement, created_at DESC);


--
-- Name: yojana_one_lifetime_approval; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX yojana_one_lifetime_approval ON public.yojana_applications USING btree (scheme_id, beneficiary_id) WHERE (status = 'APPROVED'::text);


--
-- Name: yojana_one_open_application; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX yojana_one_open_application ON public.yojana_applications USING btree (scheme_id, beneficiary_id) WHERE (status <> ALL (ARRAY['APPROVED'::text, 'REJECTED'::text, 'CANCELLED'::text]));


--
-- Name: yojana_one_unverified_active_application; Type: INDEX; Schema: public; Owner: ghhf_owner
--

CREATE UNIQUE INDEX yojana_one_unverified_active_application ON public.yojana_applications USING btree (scheme_id, applicant_id) WHERE ((beneficiary_id IS NULL) AND (status <> ALL (ARRAY['APPROVED'::text, 'REJECTED'::text, 'CANCELLED'::text])));


--
-- Name: agent_deposits agent_deposit_reference_registry; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER agent_deposit_reference_registry AFTER INSERT OR DELETE OR UPDATE ON public.agent_deposits FOR EACH ROW EXECUTE FUNCTION public.sync_financial_reference_registry();


--
-- Name: withdrawal_requests enforce_withdrawal_owner_role; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER enforce_withdrawal_owner_role BEFORE INSERT OR UPDATE ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION ghhf_withdraw.enforce_owner_role();


--
-- Name: audit_logs fc_evidence; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER fc_evidence AFTER INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.fc_evidence();


--
-- Name: financial_collections fc_freeze; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER fc_freeze BEFORE UPDATE ON public.financial_collections FOR EACH ROW EXECUTE FUNCTION public.fc_freeze();


--
-- Name: member_profiles fc_origin; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER fc_origin AFTER INSERT ON public.member_profiles FOR EACH ROW EXECUTE FUNCTION public.fc_capture();


--
-- Name: agent_profiles fc_relationship; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER fc_relationship AFTER INSERT OR UPDATE OF parent_agent_id ON public.agent_profiles FOR EACH ROW EXECUTE FUNCTION public.fc_capture();


--
-- Name: users fc_state; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER fc_state AFTER INSERT OR UPDATE OF active ON public.users FOR EACH ROW EXECUTE FUNCTION public.fc_state();


--
-- Name: agent_account_config finance_agent_config_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_agent_config_guard BEFORE INSERT OR UPDATE ON public.agent_account_config FOR EACH ROW EXECUTE FUNCTION public.finance_agent_config_guard();


--
-- Name: agent_deposit_allocations finance_allocation_commit_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE CONSTRAINT TRIGGER finance_allocation_commit_guard AFTER INSERT ON public.agent_deposit_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.finance_allocation_commit_guard();


--
-- Name: agent_deposit_allocations finance_allocation_immutable; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_allocation_immutable BEFORE DELETE OR UPDATE ON public.agent_deposit_allocations FOR EACH ROW EXECUTE FUNCTION public.finance_allocation_immutable();


--
-- Name: agent_deposit_allocations finance_allocation_insert_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_allocation_insert_guard BEFORE INSERT ON public.agent_deposit_allocations FOR EACH ROW EXECUTE FUNCTION public.finance_allocation_insert_guard();


--
-- Name: donation_campaigns finance_campaign_classification_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_campaign_classification_guard BEFORE INSERT OR UPDATE OF fund_classification ON public.donation_campaigns FOR EACH ROW EXECUTE FUNCTION public.finance_campaign_classification_guard();


--
-- Name: agent_custody_records finance_custody_transition_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_custody_transition_guard BEFORE DELETE OR UPDATE ON public.agent_custody_records FOR EACH ROW EXECUTE FUNCTION public.finance_custody_transition_guard();


--
-- Name: agent_deposits finance_deposit_transition_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_deposit_transition_guard BEFORE DELETE OR UPDATE ON public.agent_deposits FOR EACH ROW EXECUTE FUNCTION public.finance_deposit_transition_guard();


--
-- Name: financial_journals finance_journal_lifecycle_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER finance_journal_lifecycle_guard BEFORE INSERT OR DELETE OR UPDATE OF status ON public.financial_journals FOR EACH ROW EXECUTE FUNCTION public.finance_journal_lifecycle_guard();


--
-- Name: financial_collections financial_collection_reference_registry; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER financial_collection_reference_registry AFTER INSERT OR DELETE OR UPDATE ON public.financial_collections FOR EACH ROW EXECUTE FUNCTION public.sync_financial_reference_registry();


--
-- Name: financial_donations financial_donation_reference_registry; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER financial_donation_reference_registry AFTER INSERT OR DELETE OR UPDATE ON public.financial_donations FOR EACH ROW EXECUTE FUNCTION public.sync_financial_reference_registry();


--
-- Name: financial_journals financial_posted_journal_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER financial_posted_journal_guard BEFORE UPDATE OF status ON public.financial_journals FOR EACH ROW EXECUTE FUNCTION public.financial_guard_posted_journal();


--
-- Name: financial_journals financial_posted_journal_immutable; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER financial_posted_journal_immutable BEFORE UPDATE ON public.financial_journals FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_journal_mutation();


--
-- Name: financial_journal_lines financial_posted_journal_line_immutable; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER financial_posted_journal_line_immutable BEFORE INSERT OR DELETE OR UPDATE ON public.financial_journal_lines FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_journal_line_mutation();


--
-- Name: collection_payer_photos protect_collection_payer_photo; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER protect_collection_payer_photo BEFORE INSERT OR DELETE OR UPDATE ON public.collection_payer_photos FOR EACH ROW EXECUTE FUNCTION public.protect_collection_payer_photo();


--
-- Name: agent_custody_records qa_custody_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER qa_custody_guard BEFORE INSERT OR UPDATE ON public.agent_custody_records FOR EACH ROW EXECUTE FUNCTION public.qa_custody_guard();


--
-- Name: agent_deposits qa_deposit_guard; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER qa_deposit_guard BEFORE INSERT OR UPDATE ON public.agent_deposits FOR EACH ROW EXECUTE FUNCTION public.qa_deposit_guard();


--
-- Name: identity_cards r11_cards; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_cards BEFORE UPDATE ON public.identity_cards FOR EACH ROW WHEN (((CURRENT_USER = 'app_role'::name) AND ((old.status IS DISTINCT FROM 'issued'::text) OR (new.status IS DISTINCT FROM 'superseded'::text)))) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_collections r11_collect; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_collect BEFORE INSERT ON public.financial_collections FOR EACH ROW WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_collect();


--
-- Name: user_permissions r11_default_read; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_default_read BEFORE INSERT ON public.user_permissions FOR EACH ROW WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_default_read();


--
-- Name: agent_account_config r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.agent_account_config FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: agent_levels r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.agent_levels FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: areas r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.areas FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: donation_campaigns r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.donation_campaigns FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: fc_member r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.fc_member FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: feature_flags r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.feature_flags FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_account_mappings r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_account_mappings FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_accounts r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_accounts FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_donations r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_donations FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_evidence r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_evidence FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_journal_lines r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_journal_lines FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_payment_methods r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_payment_methods FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_receipts r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_receipts FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_settings r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.financial_settings FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: incentive_ledger r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.incentive_ledger FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: incentive_rules r11_lock_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_lock_only BEFORE UPDATE ON public.incentive_rules FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_reference_registry r11_registry; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_registry BEFORE DELETE ON public.financial_reference_registry FOR EACH STATEMENT WHEN (((CURRENT_USER = 'app_role'::name) AND (pg_trigger_depth() = 0))) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: identity_card_templates r11_templates; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER r11_templates BEFORE UPDATE ON public.identity_card_templates FOR EACH STATEMENT WHEN ((CURRENT_USER = 'app_role'::name)) EXECUTE FUNCTION public.r11_lock_only();


--
-- Name: financial_collections require_collection_payer_photo; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER require_collection_payer_photo BEFORE INSERT OR UPDATE OF status ON public.financial_collections FOR EACH ROW EXECUTE FUNCTION public.require_collection_payer_photo();


--
-- Name: withdrawal_requests trg_audit_withdrawal_workflow; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_audit_withdrawal_workflow AFTER INSERT OR UPDATE ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION public.audit_withdrawal_workflow();


--
-- Name: withdrawal_requests trg_complete_withdrawal; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_complete_withdrawal AFTER UPDATE ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION public.complete_withdrawal();


--
-- Name: financial_collections trg_queue_collection_incentive; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_queue_collection_incentive AFTER UPDATE ON public.financial_collections FOR EACH ROW EXECUTE FUNCTION public.queue_collection_approval_incentive();


--
-- Name: member_profiles trg_queue_member_incentive; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_queue_member_incentive AFTER INSERT OR UPDATE ON public.member_profiles FOR EACH ROW EXECUTE FUNCTION public.queue_member_registration_incentive();


--
-- Name: agent_profiles trg_queue_sub_agent_incentive; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_queue_sub_agent_incentive AFTER INSERT ON public.agent_profiles FOR EACH ROW EXECUTE FUNCTION public.queue_sub_agent_registration_incentive();


--
-- Name: withdrawal_requests trg_release_withdrawal_balance; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_release_withdrawal_balance AFTER UPDATE ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION public.release_withdrawal_balance();


--
-- Name: withdrawal_requests trg_reserve_withdrawal_balance; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER trg_reserve_withdrawal_balance AFTER INSERT ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION public.reserve_withdrawal_balance();


--
-- Name: workspace_history workspace_history_append_only; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER workspace_history_append_only BEFORE DELETE OR UPDATE ON public.workspace_history FOR EACH ROW EXECUTE FUNCTION public.prevent_workspace_history_mutation();


--
-- Name: yojana_allocations yojana_allocation_integrity; Type: TRIGGER; Schema: public; Owner: ghhf_owner
--

CREATE TRIGGER yojana_allocation_integrity BEFORE INSERT OR UPDATE ON public.yojana_allocations FOR EACH ROW EXECUTE FUNCTION public.validate_yojana_allocation();


--
-- Name: accounts accounts_bank_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.accounts
    ADD CONSTRAINT accounts_bank_fkey FOREIGN KEY (bank) REFERENCES public.financial_accounts(id);


--
-- Name: accounts accounts_payable_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.accounts
    ADD CONSTRAINT accounts_payable_fkey FOREIGN KEY (payable) REFERENCES public.financial_accounts(id);


--
-- Name: bank_revisions bank_revisions_actor_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.bank_revisions
    ADD CONSTRAINT bank_revisions_actor_fkey FOREIGN KEY (actor) REFERENCES public.users(id);


--
-- Name: bank_revisions bank_revisions_request_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.bank_revisions
    ADD CONSTRAINT bank_revisions_request_fkey FOREIGN KEY (request) REFERENCES public.withdrawal_requests(id);


--
-- Name: journal_lines journal_lines_journal_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journal_lines
    ADD CONSTRAINT journal_lines_journal_fkey FOREIGN KEY (journal) REFERENCES ghhf_withdraw.journals(id);


--
-- Name: journals journals_actor_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_actor_fkey FOREIGN KEY (actor) REFERENCES public.users(id);


--
-- Name: journals journals_credit_account_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_credit_account_fkey FOREIGN KEY (credit_account) REFERENCES public.financial_accounts(id);


--
-- Name: journals journals_debit_account_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_debit_account_fkey FOREIGN KEY (debit_account) REFERENCES public.financial_accounts(id);


--
-- Name: journals journals_withdrawal_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.journals
    ADD CONSTRAINT journals_withdrawal_fkey FOREIGN KEY (withdrawal) REFERENCES public.withdrawal_requests(id);


--
-- Name: requests requests_actor_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.requests
    ADD CONSTRAINT requests_actor_fkey FOREIGN KEY (actor) REFERENCES public.users(id);


--
-- Name: requests requests_request_fkey; Type: FK CONSTRAINT; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

ALTER TABLE ONLY ghhf_withdraw.requests
    ADD CONSTRAINT requests_request_fkey FOREIGN KEY (request) REFERENCES public.withdrawal_requests(id);


--
-- Name: admin_backup_records admin_backup_records_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.admin_backup_records
    ADD CONSTRAINT admin_backup_records_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: agent_account_config agent_account_config_bank_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_account_config
    ADD CONSTRAINT agent_account_config_bank_id_fkey FOREIGN KEY (bank_id) REFERENCES public.financial_accounts(id);


--
-- Name: agent_account_config agent_account_config_receivable_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_account_config
    ADD CONSTRAINT agent_account_config_receivable_id_fkey FOREIGN KEY (receivable_id) REFERENCES public.financial_accounts(id);


--
-- Name: agent_bank_details agent_bank_details_agent_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_bank_details
    ADD CONSTRAINT agent_bank_details_agent_user_id_fkey FOREIGN KEY (agent_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: agent_bank_details agent_bank_details_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_bank_details
    ADD CONSTRAINT agent_bank_details_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: agent_collection_photo_intake agent_collection_photo_intake_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_collection_photo_intake
    ADD CONSTRAINT agent_collection_photo_intake_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.financial_collections(id);


--
-- Name: agent_collection_photo_intake agent_collection_photo_intake_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_collection_photo_intake
    ADD CONSTRAINT agent_collection_photo_intake_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: agent_custody_records agent_custody_records_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_custody_records
    ADD CONSTRAINT agent_custody_records_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: agent_custody_records agent_custody_records_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_custody_records
    ADD CONSTRAINT agent_custody_records_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.financial_collections(id);


--
-- Name: agent_custody_records agent_custody_records_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_custody_records
    ADD CONSTRAINT agent_custody_records_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES public.users(id);


--
-- Name: agent_custody_records agent_custody_records_declared_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_custody_records
    ADD CONSTRAINT agent_custody_records_declared_by_fkey FOREIGN KEY (declared_by) REFERENCES public.users(id);


--
-- Name: agent_deposit_allocations agent_deposit_allocations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_allocations
    ADD CONSTRAINT agent_deposit_allocations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: agent_deposit_allocations agent_deposit_allocations_custody_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_allocations
    ADD CONSTRAINT agent_deposit_allocations_custody_id_fkey FOREIGN KEY (custody_id) REFERENCES public.agent_custody_records(id);


--
-- Name: agent_deposit_allocations agent_deposit_allocations_deposit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_allocations
    ADD CONSTRAINT agent_deposit_allocations_deposit_id_fkey FOREIGN KEY (deposit_id) REFERENCES public.agent_deposits(id);


--
-- Name: agent_deposit_evidence agent_deposit_evidence_deposit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_evidence
    ADD CONSTRAINT agent_deposit_evidence_deposit_id_fkey FOREIGN KEY (deposit_id) REFERENCES public.agent_deposits(id);


--
-- Name: agent_deposit_evidence agent_deposit_evidence_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposit_evidence
    ADD CONSTRAINT agent_deposit_evidence_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: agent_deposits agent_deposits_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposits
    ADD CONSTRAINT agent_deposits_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: agent_deposits agent_deposits_reconciled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposits
    ADD CONSTRAINT agent_deposits_reconciled_by_fkey FOREIGN KEY (reconciled_by) REFERENCES public.users(id);


--
-- Name: agent_deposits agent_deposits_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposits
    ADD CONSTRAINT agent_deposits_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id);


--
-- Name: agent_deposits agent_deposits_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_deposits
    ADD CONSTRAINT agent_deposits_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: agent_documents agent_documents_agent_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_documents
    ADD CONSTRAINT agent_documents_agent_user_id_fkey FOREIGN KEY (agent_user_id) REFERENCES public.users(id);


--
-- Name: agent_documents agent_documents_issued_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_documents
    ADD CONSTRAINT agent_documents_issued_by_fkey FOREIGN KEY (issued_by) REFERENCES public.users(id);


--
-- Name: agent_documents agent_documents_revoked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_documents
    ADD CONSTRAINT agent_documents_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES public.users(id);


--
-- Name: agent_documents agent_documents_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_documents
    ADD CONSTRAINT agent_documents_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.document_templates(id);


--
-- Name: agent_fund_accounts agent_fund_accounts_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_accounts
    ADD CONSTRAINT agent_fund_accounts_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: agent_fund_reconciliations agent_fund_reconciliations_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_reconciliations
    ADD CONSTRAINT agent_fund_reconciliations_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agent_fund_accounts(agent_id);


--
-- Name: agent_fund_reconciliations agent_fund_reconciliations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_reconciliations
    ADD CONSTRAINT agent_fund_reconciliations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: agent_fund_transactions agent_fund_transaction_reconciliation_fk; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_transactions
    ADD CONSTRAINT agent_fund_transaction_reconciliation_fk FOREIGN KEY (reconciliation_id) REFERENCES public.agent_fund_reconciliations(id);


--
-- Name: agent_fund_transactions agent_fund_transactions_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_transactions
    ADD CONSTRAINT agent_fund_transactions_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agent_fund_accounts(agent_id);


--
-- Name: agent_fund_transactions agent_fund_transactions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_fund_transactions
    ADD CONSTRAINT agent_fund_transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: agent_level_history agent_level_history_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_level_history
    ADD CONSTRAINT agent_level_history_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: agent_level_history agent_level_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_level_history
    ADD CONSTRAINT agent_level_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id);


--
-- Name: agent_level_history agent_level_history_new_level_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_level_history
    ADD CONSTRAINT agent_level_history_new_level_id_fkey FOREIGN KEY (new_level_id) REFERENCES public.agent_levels(id);


--
-- Name: agent_level_history agent_level_history_old_level_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_level_history
    ADD CONSTRAINT agent_level_history_old_level_id_fkey FOREIGN KEY (old_level_id) REFERENCES public.agent_levels(id);


--
-- Name: agent_profiles agent_profiles_area_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_profiles
    ADD CONSTRAINT agent_profiles_area_id_fkey FOREIGN KEY (area_id) REFERENCES public.areas(id);


--
-- Name: agent_profiles agent_profiles_level_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_profiles
    ADD CONSTRAINT agent_profiles_level_id_fkey FOREIGN KEY (level_id) REFERENCES public.agent_levels(id);


--
-- Name: agent_profiles agent_profiles_parent_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_profiles
    ADD CONSTRAINT agent_profiles_parent_agent_id_fkey FOREIGN KEY (parent_agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: agent_profiles agent_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.agent_profiles
    ADD CONSTRAINT agent_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: areas areas_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.areas
    ADD CONSTRAINT areas_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.areas(id);


--
-- Name: audit_logs audit_logs_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: benefit_evidence benefit_evidence_claim_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.benefit_evidence
    ADD CONSTRAINT benefit_evidence_claim_id_fkey FOREIGN KEY (claim_id) REFERENCES public.his_benefit_claims(id);


--
-- Name: benefit_evidence benefit_evidence_scheme_id_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.benefit_evidence
    ADD CONSTRAINT benefit_evidence_scheme_id_beneficiary_id_fkey FOREIGN KEY (scheme_id, beneficiary_id) REFERENCES public.yojana_beneficiaries(scheme_id, user_id);


--
-- Name: benefit_evidence benefit_evidence_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.benefit_evidence
    ADD CONSTRAINT benefit_evidence_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: broadcast_deliveries broadcast_deliveries_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_deliveries
    ADD CONSTRAINT broadcast_deliveries_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: broadcast_deliveries broadcast_deliveries_job_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_deliveries
    ADD CONSTRAINT broadcast_deliveries_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.broadcast_jobs(id);


--
-- Name: broadcast_deliveries broadcast_deliveries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_deliveries
    ADD CONSTRAINT broadcast_deliveries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: broadcast_delivery_attempts broadcast_delivery_attempts_delivery_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_delivery_attempts
    ADD CONSTRAINT broadcast_delivery_attempts_delivery_id_fkey FOREIGN KEY (delivery_id) REFERENCES public.broadcast_deliveries(id);


--
-- Name: broadcast_jobs broadcast_jobs_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_jobs
    ADD CONSTRAINT broadcast_jobs_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: broadcast_message_templates broadcast_message_templates_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_message_templates
    ADD CONSTRAINT broadcast_message_templates_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: broadcast_message_templates broadcast_message_templates_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_message_templates
    ADD CONSTRAINT broadcast_message_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: broadcast_settings broadcast_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.broadcast_settings
    ADD CONSTRAINT broadcast_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: campaign_classification_history campaign_classification_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_classification_history
    ADD CONSTRAINT campaign_classification_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: campaign_classification_history campaign_classification_history_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_classification_history
    ADD CONSTRAINT campaign_classification_history_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: campaign_popup_history campaign_popup_history_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_popup_history
    ADD CONSTRAINT campaign_popup_history_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: campaign_popup_history campaign_popup_history_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_popup_history
    ADD CONSTRAINT campaign_popup_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: campaign_recipients campaign_recipients_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_recipients
    ADD CONSTRAINT campaign_recipients_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: campaign_recipients campaign_recipients_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.campaign_recipients
    ADD CONSTRAINT campaign_recipients_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: collection_payer_photos collection_payer_photos_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_payer_photos
    ADD CONSTRAINT collection_payer_photos_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.financial_collections(id);


--
-- Name: collection_payer_photos collection_payer_photos_payer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_payer_photos
    ADD CONSTRAINT collection_payer_photos_payer_id_fkey FOREIGN KEY (payer_id) REFERENCES public.users(id);


--
-- Name: collection_payer_photos collection_payer_photos_source_kyc_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_payer_photos
    ADD CONSTRAINT collection_payer_photos_source_kyc_id_fkey FOREIGN KEY (source_kyc_id) REFERENCES public.member_kyc_documents(id);


--
-- Name: collection_payer_photos collection_payer_photos_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_payer_photos
    ADD CONSTRAINT collection_payer_photos_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: collection_records collection_records_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.collection_records
    ADD CONSTRAINT collection_records_id_fkey FOREIGN KEY (id) REFERENCES public.financial_collections(id);


--
-- Name: death_claim_documents death_claim_documents_claim_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claim_documents
    ADD CONSTRAINT death_claim_documents_claim_id_fkey FOREIGN KEY (claim_id) REFERENCES public.death_claims(id) ON DELETE CASCADE;


--
-- Name: death_claim_documents death_claim_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claim_documents
    ADD CONSTRAINT death_claim_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: death_claim_history death_claim_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claim_history
    ADD CONSTRAINT death_claim_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: death_claim_history death_claim_history_claim_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claim_history
    ADD CONSTRAINT death_claim_history_claim_id_fkey FOREIGN KEY (claim_id) REFERENCES public.death_claims(id) ON DELETE CASCADE;


--
-- Name: death_claims death_claims_approving_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_approving_admin_id_fkey FOREIGN KEY (approving_admin_id) REFERENCES public.users(id);


--
-- Name: death_claims death_claims_assigned_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_assigned_agent_id_fkey FOREIGN KEY (assigned_agent_id) REFERENCES public.users(id);


--
-- Name: death_claims death_claims_current_holder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_current_holder_id_fkey FOREIGN KEY (current_holder_id) REFERENCES public.users(id);


--
-- Name: death_claims death_claims_deceased_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_deceased_user_id_fkey FOREIGN KEY (deceased_user_id) REFERENCES public.users(id);


--
-- Name: death_claims death_claims_late_exception_decided_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_late_exception_decided_by_fkey FOREIGN KEY (late_exception_decided_by) REFERENCES public.users(id);


--
-- Name: death_claims death_claims_requester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_claims
    ADD CONSTRAINT death_claims_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public.users(id);


--
-- Name: death_verification_records death_verification_records_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_verification_records
    ADD CONSTRAINT death_verification_records_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: death_verification_records death_verification_records_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.death_verification_records
    ADD CONSTRAINT death_verification_records_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: document_templates document_templates_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.document_templates
    ADD CONSTRAINT document_templates_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: document_templates document_templates_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.document_templates
    ADD CONSTRAINT document_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: donation_broadcast_audit donation_broadcast_audit_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_broadcast_audit
    ADD CONSTRAINT donation_broadcast_audit_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: donation_campaigns donation_campaigns_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_campaigns
    ADD CONSTRAINT donation_campaigns_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: donation_campaigns donation_campaigns_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_campaigns
    ADD CONSTRAINT donation_campaigns_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: donation_campaigns donation_campaigns_image_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_campaigns
    ADD CONSTRAINT donation_campaigns_image_file_id_fkey FOREIGN KEY (image_file_id) REFERENCES public.donation_request_files(id);


--
-- Name: donation_campaigns donation_campaigns_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_campaigns
    ADD CONSTRAINT donation_campaigns_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.donation_requests(id);


--
-- Name: donation_records donation_records_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_records
    ADD CONSTRAINT donation_records_id_fkey FOREIGN KEY (id) REFERENCES public.financial_donations(id);


--
-- Name: donation_request_files donation_request_files_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_request_files
    ADD CONSTRAINT donation_request_files_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.donation_requests(id);


--
-- Name: donation_request_files donation_request_files_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_request_files
    ADD CONSTRAINT donation_request_files_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: donation_requests donation_requests_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_requests
    ADD CONSTRAINT donation_requests_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: donation_requests donation_requests_campaign_fk; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_requests
    ADD CONSTRAINT donation_requests_campaign_fk FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: donation_requests donation_requests_rejected_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_requests
    ADD CONSTRAINT donation_requests_rejected_by_fkey FOREIGN KEY (rejected_by) REFERENCES public.users(id);


--
-- Name: donation_requests donation_requests_requester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.donation_requests
    ADD CONSTRAINT donation_requests_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public.users(id);


--
-- Name: employee_attendance_evidence employee_attendance_evidence_attendance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance_evidence
    ADD CONSTRAINT employee_attendance_evidence_attendance_id_fkey FOREIGN KEY (attendance_id) REFERENCES public.employee_attendance(id) ON DELETE CASCADE;


--
-- Name: employee_attendance_evidence employee_attendance_evidence_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance_evidence
    ADD CONSTRAINT employee_attendance_evidence_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: employee_attendance_history employee_attendance_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance_history
    ADD CONSTRAINT employee_attendance_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: employee_attendance_history employee_attendance_history_attendance_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance_history
    ADD CONSTRAINT employee_attendance_history_attendance_id_fkey FOREIGN KEY (attendance_id) REFERENCES public.employee_attendance(id) ON DELETE CASCADE;


--
-- Name: employee_attendance employee_attendance_recording_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance
    ADD CONSTRAINT employee_attendance_recording_actor_id_fkey FOREIGN KEY (recording_actor_id) REFERENCES public.users(id);


--
-- Name: employee_attendance employee_attendance_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance
    ADD CONSTRAINT employee_attendance_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: employee_attendance employee_attendance_verification_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_attendance
    ADD CONSTRAINT employee_attendance_verification_actor_id_fkey FOREIGN KEY (verification_actor_id) REFERENCES public.users(id);


--
-- Name: employee_departments employee_departments_head_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_departments
    ADD CONSTRAINT employee_departments_head_user_id_fkey FOREIGN KEY (head_user_id) REFERENCES public.users(id);


--
-- Name: employee_document_versions employee_document_versions_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_document_versions
    ADD CONSTRAINT employee_document_versions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.employee_documents(id) ON DELETE CASCADE;


--
-- Name: employee_document_versions employee_document_versions_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_document_versions
    ADD CONSTRAINT employee_document_versions_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: employee_documents employee_documents_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_documents employee_documents_issued_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_issued_by_fkey FOREIGN KEY (issued_by) REFERENCES public.users(id);


--
-- Name: employee_documents employee_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_documents
    ADD CONSTRAINT employee_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: employee_incentive_records employee_incentive_records_approval_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_records
    ADD CONSTRAINT employee_incentive_records_approval_actor_id_fkey FOREIGN KEY (approval_actor_id) REFERENCES public.users(id);


--
-- Name: employee_incentive_records employee_incentive_records_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_records
    ADD CONSTRAINT employee_incentive_records_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_incentive_records employee_incentive_records_incentive_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_records
    ADD CONSTRAINT employee_incentive_records_incentive_rule_id_fkey FOREIGN KEY (incentive_rule_id) REFERENCES public.employee_incentive_rules(id);


--
-- Name: employee_incentive_rules employee_incentive_rules_eligible_designation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_rules
    ADD CONSTRAINT employee_incentive_rules_eligible_designation_id_fkey FOREIGN KEY (eligible_designation_id) REFERENCES public.designations(id);


--
-- Name: employee_incentive_rules employee_incentive_rules_eligible_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_incentive_rules
    ADD CONSTRAINT employee_incentive_rules_eligible_employee_id_fkey FOREIGN KEY (eligible_employee_id) REFERENCES public.users(id);


--
-- Name: employee_leave_allocations employee_leave_allocations_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_allocations
    ADD CONSTRAINT employee_leave_allocations_policy_id_fkey FOREIGN KEY (policy_id) REFERENCES public.employee_leave_policies(id);


--
-- Name: employee_leave_allocations employee_leave_allocations_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_allocations
    ADD CONSTRAINT employee_leave_allocations_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.employee_leave_requests(id);


--
-- Name: employee_leave_balances employee_leave_balances_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_balances
    ADD CONSTRAINT employee_leave_balances_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_leave_balances employee_leave_balances_leave_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_balances
    ADD CONSTRAINT employee_leave_balances_leave_type_id_fkey FOREIGN KEY (leave_type_id) REFERENCES public.employee_leave_types(id);


--
-- Name: employee_leave_policies employee_leave_policies_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_policies
    ADD CONSTRAINT employee_leave_policies_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_leave_policies employee_leave_policies_leave_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_policies
    ADD CONSTRAINT employee_leave_policies_leave_type_id_fkey FOREIGN KEY (leave_type_id) REFERENCES public.employee_leave_types(id);


--
-- Name: employee_leave_requests employee_leave_requests_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_requests
    ADD CONSTRAINT employee_leave_requests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_leave_requests employee_leave_requests_leave_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_leave_requests
    ADD CONSTRAINT employee_leave_requests_leave_type_id_fkey FOREIGN KEY (leave_type_id) REFERENCES public.employee_leave_types(id);


--
-- Name: employee_profiles employee_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_profiles
    ADD CONSTRAINT employee_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: employee_salary_components employee_salary_components_salary_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_components
    ADD CONSTRAINT employee_salary_components_salary_record_id_fkey FOREIGN KEY (salary_record_id) REFERENCES public.employee_salary_records(id) ON DELETE CASCADE;


--
-- Name: employee_salary_history employee_salary_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_history
    ADD CONSTRAINT employee_salary_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: employee_salary_history employee_salary_history_salary_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_history
    ADD CONSTRAINT employee_salary_history_salary_record_id_fkey FOREIGN KEY (salary_record_id) REFERENCES public.employee_salary_records(id) ON DELETE CASCADE;


--
-- Name: employee_salary_records employee_salary_records_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_records
    ADD CONSTRAINT employee_salary_records_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: employee_salary_records employee_salary_records_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_records
    ADD CONSTRAINT employee_salary_records_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_salary_records employee_salary_records_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_salary_records
    ADD CONSTRAINT employee_salary_records_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id);


--
-- Name: employee_task_assignments employee_task_assignments_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_assignments
    ADD CONSTRAINT employee_task_assignments_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: employee_task_assignments employee_task_assignments_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_assignments
    ADD CONSTRAINT employee_task_assignments_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id);


--
-- Name: employee_task_assignments employee_task_assignments_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_assignments
    ADD CONSTRAINT employee_task_assignments_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.employee_tasks(id) ON DELETE CASCADE;


--
-- Name: employee_task_updates employee_task_updates_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_updates
    ADD CONSTRAINT employee_task_updates_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.employee_tasks(id) ON DELETE CASCADE;


--
-- Name: employee_task_updates employee_task_updates_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_task_updates
    ADD CONSTRAINT employee_task_updates_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: employee_tasks employee_tasks_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_tasks
    ADD CONSTRAINT employee_tasks_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: employee_tasks employee_tasks_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_tasks
    ADD CONSTRAINT employee_tasks_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id);


--
-- Name: employee_tasks employee_tasks_final_approval_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_tasks
    ADD CONSTRAINT employee_tasks_final_approval_actor_id_fkey FOREIGN KEY (final_approval_actor_id) REFERENCES public.users(id);


--
-- Name: employee_work_report_evidence employee_work_report_evidence_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_report_evidence
    ADD CONSTRAINT employee_work_report_evidence_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.employee_work_reports(id);


--
-- Name: employee_work_reports employee_work_reports_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_reports
    ADD CONSTRAINT employee_work_reports_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.users(id);


--
-- Name: employee_work_reports employee_work_reports_feedback_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.employee_work_reports
    ADD CONSTRAINT employee_work_reports_feedback_employee_id_fkey FOREIGN KEY (feedback_employee_id) REFERENCES public.users(id);


--
-- Name: fc_change fc_change_audit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_change
    ADD CONSTRAINT fc_change_audit_id_fkey FOREIGN KEY (audit_id) REFERENCES public.audit_logs(id);


--
-- Name: fc_change fc_change_uid_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_change
    ADD CONSTRAINT fc_change_uid_fkey FOREIGN KEY (uid) REFERENCES public.fc_identity(uid);


--
-- Name: fc_gate fc_gate_enabled_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_gate
    ADD CONSTRAINT fc_gate_enabled_by_fkey FOREIGN KEY (enabled_by) REFERENCES public.users(id);


--
-- Name: fc_identity fc_identity_uid_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_identity
    ADD CONSTRAINT fc_identity_uid_fkey FOREIGN KEY (uid) REFERENCES public.users(id);


--
-- Name: fc_member fc_member_audit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_member
    ADD CONSTRAINT fc_member_audit_id_fkey FOREIGN KEY (audit_id) REFERENCES public.audit_logs(id);


--
-- Name: fc_member fc_member_member_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_member
    ADD CONSTRAINT fc_member_member_fkey FOREIGN KEY (member) REFERENCES public.users(id);


--
-- Name: fc_member fc_member_sponsor_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_member
    ADD CONSTRAINT fc_member_sponsor_fkey FOREIGN KEY (sponsor) REFERENCES public.users(id);


--
-- Name: fc_origin fc_origin_member_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_origin
    ADD CONSTRAINT fc_origin_member_fkey FOREIGN KEY (member) REFERENCES public.users(id);


--
-- Name: fc_origin fc_origin_sponsor_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_origin
    ADD CONSTRAINT fc_origin_sponsor_fkey FOREIGN KEY (sponsor) REFERENCES public.users(id);


--
-- Name: fc_outcome fc_outcome_collection_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_outcome
    ADD CONSTRAINT fc_outcome_collection_fkey FOREIGN KEY (collection) REFERENCES public.financial_collections(id);


--
-- Name: fc_outcome fc_outcome_receipt_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_outcome
    ADD CONSTRAINT fc_outcome_receipt_fkey FOREIGN KEY (receipt) REFERENCES public.financial_receipts(id);


--
-- Name: fc_parent fc_parent_audit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_parent
    ADD CONSTRAINT fc_parent_audit_id_fkey FOREIGN KEY (audit_id) REFERENCES public.audit_logs(id);


--
-- Name: fc_parent fc_parent_parent_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_parent
    ADD CONSTRAINT fc_parent_parent_fkey FOREIGN KEY (parent) REFERENCES public.users(id);


--
-- Name: fc_parent fc_parent_uid_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_parent
    ADD CONSTRAINT fc_parent_uid_fkey FOREIGN KEY (uid) REFERENCES public.fc_identity(uid);


--
-- Name: fc_private_document fc_private_document_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_private_document
    ADD CONSTRAINT fc_private_document_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.withdrawal_documents(id);


--
-- Name: fc_registration fc_registration_collection_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_registration
    ADD CONSTRAINT fc_registration_collection_fkey FOREIGN KEY (collection) REFERENCES public.financial_collections(id);


--
-- Name: fc_registration fc_registration_member_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_registration
    ADD CONSTRAINT fc_registration_member_fkey FOREIGN KEY (member) REFERENCES public.users(id);


--
-- Name: fc_reversal fc_reversal_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_reversal
    ADD CONSTRAINT fc_reversal_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: fc_reversal fc_reversal_collection_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_reversal
    ADD CONSTRAINT fc_reversal_collection_fkey FOREIGN KEY (collection) REFERENCES public.fc_outcome(collection);


--
-- Name: fc_reversal fc_reversal_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_reversal
    ADD CONSTRAINT fc_reversal_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id);


--
-- Name: fc_withdraw_key fc_withdraw_key_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_withdraw_key
    ADD CONSTRAINT fc_withdraw_key_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id);


--
-- Name: fc_withdraw_key fc_withdraw_key_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.fc_withdraw_key
    ADD CONSTRAINT fc_withdraw_key_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.withdrawal_requests(id);


--
-- Name: financial_account_mappings financial_account_mappings_configured_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_account_mappings
    ADD CONSTRAINT financial_account_mappings_configured_by_fkey FOREIGN KEY (configured_by) REFERENCES public.users(id);


--
-- Name: financial_account_mappings financial_account_mappings_credit_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_account_mappings
    ADD CONSTRAINT financial_account_mappings_credit_account_id_fkey FOREIGN KEY (credit_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: financial_account_mappings financial_account_mappings_debit_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_account_mappings
    ADD CONSTRAINT financial_account_mappings_debit_account_id_fkey FOREIGN KEY (debit_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: financial_accounts financial_accounts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_accounts
    ADD CONSTRAINT financial_accounts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: financial_collections financial_collections_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: financial_collections financial_collections_cash_custody_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_cash_custody_agent_id_fkey FOREIGN KEY (cash_custody_agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: financial_collections financial_collections_collector_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_collector_id_fkey FOREIGN KEY (collector_id) REFERENCES public.users(id);


--
-- Name: financial_collections financial_collections_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: financial_collections financial_collections_payer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_payer_id_fkey FOREIGN KEY (payer_id) REFERENCES public.users(id);


--
-- Name: financial_collections financial_collections_rejected_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_rejected_by_fkey FOREIGN KEY (rejected_by) REFERENCES public.users(id);


--
-- Name: financial_collections financial_collections_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_collections
    ADD CONSTRAINT financial_collections_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: financial_donations financial_donations_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: financial_donations financial_donations_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: financial_donations financial_donations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: financial_donations financial_donations_donor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_donor_user_id_fkey FOREIGN KEY (donor_user_id) REFERENCES public.users(id);


--
-- Name: financial_donations financial_donations_rejected_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_rejected_by_fkey FOREIGN KEY (rejected_by) REFERENCES public.users(id);


--
-- Name: financial_donations financial_donations_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_donations
    ADD CONSTRAINT financial_donations_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: financial_evidence financial_evidence_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_evidence
    ADD CONSTRAINT financial_evidence_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.financial_collections(id) ON DELETE CASCADE;


--
-- Name: financial_evidence financial_evidence_donation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_evidence
    ADD CONSTRAINT financial_evidence_donation_id_fkey FOREIGN KEY (donation_id) REFERENCES public.financial_donations(id) ON DELETE CASCADE;


--
-- Name: financial_evidence financial_evidence_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_evidence
    ADD CONSTRAINT financial_evidence_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: financial_idempotency financial_idempotency_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_idempotency
    ADD CONSTRAINT financial_idempotency_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: financial_journal_lines financial_journal_lines_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journal_lines
    ADD CONSTRAINT financial_journal_lines_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.financial_accounts(id);


--
-- Name: financial_journal_lines financial_journal_lines_journal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journal_lines
    ADD CONSTRAINT financial_journal_lines_journal_id_fkey FOREIGN KEY (journal_id) REFERENCES public.financial_journals(id);


--
-- Name: financial_journals financial_journals_posting_actor_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journals
    ADD CONSTRAINT financial_journals_posting_actor_fkey FOREIGN KEY (posting_actor) REFERENCES public.users(id);


--
-- Name: financial_journals financial_journals_reversal_of_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journals
    ADD CONSTRAINT financial_journals_reversal_of_fkey FOREIGN KEY (reversal_of) REFERENCES public.financial_journals(id);


--
-- Name: financial_journals financial_journals_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_journals
    ADD CONSTRAINT financial_journals_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.financial_transactions(id);


--
-- Name: financial_receipts financial_receipts_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_receipts
    ADD CONSTRAINT financial_receipts_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.financial_transactions(id);


--
-- Name: financial_reconciliation_items financial_reconciliation_items_reconciliation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reconciliation_items
    ADD CONSTRAINT financial_reconciliation_items_reconciliation_id_fkey FOREIGN KEY (reconciliation_id) REFERENCES public.financial_reconciliations(id);


--
-- Name: financial_reconciliation_items financial_reconciliation_items_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reconciliation_items
    ADD CONSTRAINT financial_reconciliation_items_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.financial_transactions(id);


--
-- Name: financial_reconciliations financial_reconciliations_prepared_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reconciliations
    ADD CONSTRAINT financial_reconciliations_prepared_by_fkey FOREIGN KEY (prepared_by) REFERENCES public.users(id);


--
-- Name: financial_reconciliations financial_reconciliations_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_reconciliations
    ADD CONSTRAINT financial_reconciliations_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: financial_review_history financial_review_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_review_history
    ADD CONSTRAINT financial_review_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: financial_settings financial_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_settings
    ADD CONSTRAINT financial_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: financial_transactions financial_transactions_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.financial_collections(id);


--
-- Name: financial_transactions financial_transactions_deposit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_deposit_id_fkey FOREIGN KEY (deposit_id) REFERENCES public.agent_deposits(id);


--
-- Name: financial_transactions financial_transactions_donation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_donation_id_fkey FOREIGN KEY (donation_id) REFERENCES public.financial_donations(id);


--
-- Name: financial_transactions financial_transactions_posting_actor_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.financial_transactions
    ADD CONSTRAINT financial_transactions_posting_actor_fkey FOREIGN KEY (posting_actor) REFERENCES public.users(id);


--
-- Name: his_benefit_claims his_benefit_claims_claimant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_claims
    ADD CONSTRAINT his_benefit_claims_claimant_id_fkey FOREIGN KEY (claimant_id) REFERENCES public.users(id);


--
-- Name: his_benefit_claims his_benefit_claims_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_claims
    ADD CONSTRAINT his_benefit_claims_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: his_benefit_claims his_benefit_claims_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_claims
    ADD CONSTRAINT his_benefit_claims_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: his_benefit_claims his_benefit_claims_rule_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_claims
    ADD CONSTRAINT his_benefit_claims_rule_id_fkey FOREIGN KEY (rule_id) REFERENCES public.his_benefit_rules(id);


--
-- Name: his_benefit_rules his_benefit_rules_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_rules
    ADD CONSTRAINT his_benefit_rules_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: his_benefit_rules his_benefit_rules_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_benefit_rules
    ADD CONSTRAINT his_benefit_rules_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: his_claim_history his_claim_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_claim_history
    ADD CONSTRAINT his_claim_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: his_claim_history his_claim_history_claim_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.his_claim_history
    ADD CONSTRAINT his_claim_history_claim_id_fkey FOREIGN KEY (claim_id) REFERENCES public.his_benefit_claims(id);


--
-- Name: identity_card_templates identity_card_templates_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_card_templates
    ADD CONSTRAINT identity_card_templates_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: identity_cards identity_cards_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_cards
    ADD CONSTRAINT identity_cards_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id);


--
-- Name: identity_cards identity_cards_role_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_cards
    ADD CONSTRAINT identity_cards_role_code_fkey FOREIGN KEY (role_code) REFERENCES public.roles(code);


--
-- Name: identity_cards identity_cards_template_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.identity_cards
    ADD CONSTRAINT identity_cards_template_version_fkey FOREIGN KEY (template_version) REFERENCES public.identity_card_templates(version);


--
-- Name: in_app_notifications in_app_notifications_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.in_app_notifications
    ADD CONSTRAINT in_app_notifications_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: in_app_notifications in_app_notifications_delivery_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.in_app_notifications
    ADD CONSTRAINT in_app_notifications_delivery_id_fkey FOREIGN KEY (delivery_id) REFERENCES public.broadcast_deliveries(id);


--
-- Name: in_app_notifications in_app_notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.in_app_notifications
    ADD CONSTRAINT in_app_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: incentive_calculation_previews incentive_calculation_previews_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_previews
    ADD CONSTRAINT incentive_calculation_previews_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: incentive_calculation_previews incentive_calculation_previews_rules_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_previews
    ADD CONSTRAINT incentive_calculation_previews_rules_version_fkey FOREIGN KEY (rules_version) REFERENCES public.incentive_rules(version);


--
-- Name: incentive_calculation_queue incentive_calculation_queue_calculating_for_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_queue
    ADD CONSTRAINT incentive_calculation_queue_calculating_for_user_id_fkey FOREIGN KEY (calculating_for_user_id) REFERENCES public.users(id);


--
-- Name: incentive_calculation_queue incentive_calculation_queue_rules_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_queue
    ADD CONSTRAINT incentive_calculation_queue_rules_version_fkey FOREIGN KEY (rules_version) REFERENCES public.incentive_rules(version);


--
-- Name: incentive_calculation_queue incentive_calculation_queue_source_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_calculation_queue
    ADD CONSTRAINT incentive_calculation_queue_source_user_id_fkey FOREIGN KEY (source_user_id) REFERENCES public.users(id);


--
-- Name: incentive_ledger incentive_ledger_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_ledger
    ADD CONSTRAINT incentive_ledger_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: incentive_ledger incentive_ledger_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_ledger
    ADD CONSTRAINT incentive_ledger_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: incentive_ledger incentive_ledger_related_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_ledger
    ADD CONSTRAINT incentive_ledger_related_member_id_fkey FOREIGN KEY (related_member_id) REFERENCES public.users(id);


--
-- Name: incentive_ledger incentive_ledger_related_sub_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_ledger
    ADD CONSTRAINT incentive_ledger_related_sub_agent_id_fkey FOREIGN KEY (related_sub_agent_id) REFERENCES public.users(id);


--
-- Name: incentive_ledger incentive_ledger_wallet_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_ledger
    ADD CONSTRAINT incentive_ledger_wallet_user_id_fkey FOREIGN KEY (wallet_user_id) REFERENCES public.users(id);


--
-- Name: incentive_rule_versions incentive_rule_versions_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rule_versions
    ADD CONSTRAINT incentive_rule_versions_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id);


--
-- Name: incentive_rule_versions incentive_rule_versions_previous_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rule_versions
    ADD CONSTRAINT incentive_rule_versions_previous_version_fkey FOREIGN KEY (previous_version) REFERENCES public.incentive_rules(version);


--
-- Name: incentive_rule_versions incentive_rule_versions_version_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rule_versions
    ADD CONSTRAINT incentive_rule_versions_version_fkey FOREIGN KEY (version) REFERENCES public.incentive_rules(version);


--
-- Name: incentive_rules incentive_rules_activated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rules
    ADD CONSTRAINT incentive_rules_activated_by_fkey FOREIGN KEY (activated_by) REFERENCES public.users(id);


--
-- Name: incentive_rules incentive_rules_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_rules
    ADD CONSTRAINT incentive_rules_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: incentive_wallets incentive_wallets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.incentive_wallets
    ADD CONSTRAINT incentive_wallets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: member_kyc_documents member_kyc_documents_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_kyc_documents
    ADD CONSTRAINT member_kyc_documents_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: member_kyc_documents member_kyc_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_kyc_documents
    ADD CONSTRAINT member_kyc_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: member_kyc_documents member_kyc_documents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_kyc_documents
    ADD CONSTRAINT member_kyc_documents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: member_profiles member_profiles_registered_via_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_profiles
    ADD CONSTRAINT member_profiles_registered_via_agent_id_fkey FOREIGN KEY (registered_via_agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: member_profiles member_profiles_registered_via_sub_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_profiles
    ADD CONSTRAINT member_profiles_registered_via_sub_agent_id_fkey FOREIGN KEY (registered_via_sub_agent_id) REFERENCES public.agent_profiles(user_id);


--
-- Name: member_profiles member_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_profiles
    ADD CONSTRAINT member_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: member_verifications member_verifications_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_verifications
    ADD CONSTRAINT member_verifications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: member_verifications member_verifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.member_verifications
    ADD CONSTRAINT member_verifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: notification_consents notification_consents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.notification_consents
    ADD CONSTRAINT notification_consents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: payment_evidence payment_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.payment_evidence
    ADD CONSTRAINT payment_evidence_id_fkey FOREIGN KEY (id) REFERENCES public.financial_evidence(id);


--
-- Name: permission_history permission_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.permission_history
    ADD CONSTRAINT permission_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id);


--
-- Name: permission_history permission_history_permission_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.permission_history
    ADD CONSTRAINT permission_history_permission_code_fkey FOREIGN KEY (permission_code) REFERENCES public.permissions(code);


--
-- Name: permission_history permission_history_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.permission_history
    ADD CONSTRAINT permission_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: registration_application_documents registration_application_documents_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_documents
    ADD CONSTRAINT registration_application_documents_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.registration_applications(id) ON DELETE CASCADE;


--
-- Name: registration_application_documents registration_application_documents_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_documents
    ADD CONSTRAINT registration_application_documents_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: registration_application_history registration_application_history_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_history
    ADD CONSTRAINT registration_application_history_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id);


--
-- Name: registration_application_history registration_application_history_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_application_history
    ADD CONSTRAINT registration_application_history_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.registration_applications(id) ON DELETE CASCADE;


--
-- Name: registration_applications registration_applications_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_applications
    ADD CONSTRAINT registration_applications_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: registration_applications registration_applications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.registration_applications
    ADD CONSTRAINT registration_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: user_permissions user_permissions_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.users(id);


--
-- Name: user_permissions user_permissions_permission_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_permission_code_fkey FOREIGN KEY (permission_code) REFERENCES public.permissions(code);


--
-- Name: user_permissions user_permissions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.user_permissions
    ADD CONSTRAINT user_permissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: users users_deceased_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_deceased_by_fkey FOREIGN KEY (deceased_by) REFERENCES public.users(id);


--
-- Name: users users_designation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_designation_id_fkey FOREIGN KEY (designation_id) REFERENCES public.designations(id);


--
-- Name: users users_role_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_role_code_fkey FOREIGN KEY (role_code) REFERENCES public.roles(code);


--
-- Name: withdrawal_audit_log withdrawal_audit_log_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_audit_log
    ADD CONSTRAINT withdrawal_audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: withdrawal_audit_log withdrawal_audit_log_withdrawal_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_audit_log
    ADD CONSTRAINT withdrawal_audit_log_withdrawal_request_id_fkey FOREIGN KEY (withdrawal_request_id) REFERENCES public.withdrawal_requests(id) ON DELETE CASCADE;


--
-- Name: withdrawal_documents withdrawal_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_documents
    ADD CONSTRAINT withdrawal_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: withdrawal_documents withdrawal_documents_withdrawal_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_documents
    ADD CONSTRAINT withdrawal_documents_withdrawal_request_id_fkey FOREIGN KEY (withdrawal_request_id) REFERENCES public.withdrawal_requests(id) ON DELETE CASCADE;


--
-- Name: withdrawal_requests withdrawal_requests_admin_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_admin_reviewed_by_fkey FOREIGN KEY (admin_reviewed_by) REFERENCES public.users(id);


--
-- Name: withdrawal_requests withdrawal_requests_paid_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES public.users(id);


--
-- Name: withdrawal_requests withdrawal_requests_parent_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_parent_agent_id_fkey FOREIGN KEY (parent_agent_id) REFERENCES public.users(id);


--
-- Name: withdrawal_requests withdrawal_requests_parent_agent_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_parent_agent_reviewed_by_fkey FOREIGN KEY (parent_agent_reviewed_by) REFERENCES public.users(id);


--
-- Name: withdrawal_requests withdrawal_requests_parent_final_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_parent_final_approved_by_fkey FOREIGN KEY (parent_final_approved_by) REFERENCES public.users(id);


--
-- Name: withdrawal_requests withdrawal_requests_sub_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.withdrawal_requests
    ADD CONSTRAINT withdrawal_requests_sub_agent_id_fkey FOREIGN KEY (sub_agent_id) REFERENCES public.users(id);


--
-- Name: workspace_closure_policies workspace_closure_policies_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_closure_policies
    ADD CONSTRAINT workspace_closure_policies_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: workspace_history workspace_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_history
    ADD CONSTRAINT workspace_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: workspace_history workspace_history_record_id_module_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_history
    ADD CONSTRAINT workspace_history_record_id_module_key_fkey FOREIGN KEY (record_id, module_key) REFERENCES public.workspace_records(id, module_key);


--
-- Name: workspace_media workspace_media_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_media
    ADD CONSTRAINT workspace_media_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: workspace_private_evidence workspace_private_evidence_record_id_module_key_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_private_evidence
    ADD CONSTRAINT workspace_private_evidence_record_id_module_key_fkey FOREIGN KEY (record_id, module_key) REFERENCES public.workspace_records(id, module_key);


--
-- Name: workspace_private_evidence workspace_private_evidence_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_private_evidence
    ADD CONSTRAINT workspace_private_evidence_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: workspace_records workspace_records_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_records
    ADD CONSTRAINT workspace_records_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id);


--
-- Name: workspace_records workspace_records_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_records
    ADD CONSTRAINT workspace_records_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: workspace_records workspace_records_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_records
    ADD CONSTRAINT workspace_records_owner_fkey FOREIGN KEY (owner) REFERENCES public.users(id);


--
-- Name: workspace_records workspace_records_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.workspace_records
    ADD CONSTRAINT workspace_records_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: yojana_allocations yojana_allocations_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_allocations
    ADD CONSTRAINT yojana_allocations_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.yojana_campaigns(id);


--
-- Name: yojana_allocations yojana_allocations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_allocations
    ADD CONSTRAINT yojana_allocations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: yojana_allocations yojana_allocations_financial_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_allocations
    ADD CONSTRAINT yojana_allocations_financial_transaction_id_fkey FOREIGN KEY (financial_transaction_id) REFERENCES public.financial_transactions(id);


--
-- Name: yojana_application_documents yojana_application_documents_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_application_documents
    ADD CONSTRAINT yojana_application_documents_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.yojana_applications(id);


--
-- Name: yojana_application_documents yojana_application_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_application_documents
    ADD CONSTRAINT yojana_application_documents_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: yojana_application_documents yojana_application_documents_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_application_documents
    ADD CONSTRAINT yojana_application_documents_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: yojana_applications yojana_applications_applicant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_applicant_id_fkey FOREIGN KEY (applicant_id) REFERENCES public.users(id);


--
-- Name: yojana_applications yojana_applications_assigned_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_assigned_agent_id_fkey FOREIGN KEY (assigned_agent_id) REFERENCES public.users(id);


--
-- Name: yojana_applications yojana_applications_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.yojana_verified_people(id);


--
-- Name: yojana_applications yojana_applications_parent_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_parent_agent_id_fkey FOREIGN KEY (parent_agent_id) REFERENCES public.users(id);


--
-- Name: yojana_applications yojana_applications_previous_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_previous_application_id_fkey FOREIGN KEY (previous_application_id) REFERENCES public.yojana_applications(id);


--
-- Name: yojana_applications yojana_applications_scheme_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_scheme_id_fkey FOREIGN KEY (scheme_id) REFERENCES public.yojana_schemes(id);


--
-- Name: yojana_applications yojana_applications_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id);


--
-- Name: yojana_applications yojana_applications_submitted_role_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_submitted_role_fkey FOREIGN KEY (submitted_role) REFERENCES public.roles(code);


--
-- Name: yojana_applications yojana_applications_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_applications
    ADD CONSTRAINT yojana_applications_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: yojana_beneficiaries yojana_beneficiaries_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_beneficiaries
    ADD CONSTRAINT yojana_beneficiaries_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.users(id);


--
-- Name: yojana_beneficiaries yojana_beneficiaries_scheme_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_beneficiaries
    ADD CONSTRAINT yojana_beneficiaries_scheme_id_fkey FOREIGN KEY (scheme_id) REFERENCES public.yojana_schemes(id);


--
-- Name: yojana_beneficiaries yojana_beneficiaries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_beneficiaries
    ADD CONSTRAINT yojana_beneficiaries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: yojana_campaigns yojana_campaigns_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: yojana_campaigns yojana_campaigns_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: yojana_campaigns yojana_campaigns_donation_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_donation_campaign_id_fkey FOREIGN KEY (donation_campaign_id) REFERENCES public.donation_campaigns(id);


--
-- Name: yojana_campaigns yojana_campaigns_scheme_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_campaigns
    ADD CONSTRAINT yojana_campaigns_scheme_id_fkey FOREIGN KEY (scheme_id) REFERENCES public.yojana_schemes(id);


--
-- Name: yojana_disbursements yojana_disbursements_application_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_disbursements
    ADD CONSTRAINT yojana_disbursements_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.yojana_applications(id);


--
-- Name: yojana_disbursements yojana_disbursements_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_disbursements
    ADD CONSTRAINT yojana_disbursements_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.yojana_application_documents(id);


--
-- Name: yojana_disbursements yojana_disbursements_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_disbursements
    ADD CONSTRAINT yojana_disbursements_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id);


--
-- Name: yojana_disbursements yojana_disbursements_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_disbursements
    ADD CONSTRAINT yojana_disbursements_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: yojana_membership_activation yojana_membership_activation_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_membership_activation
    ADD CONSTRAINT yojana_membership_activation_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES public.users(id);


--
-- Name: yojana_membership_activation yojana_membership_activation_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_membership_activation
    ADD CONSTRAINT yojana_membership_activation_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: yojana_schemes yojana_schemes_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_schemes
    ADD CONSTRAINT yojana_schemes_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: yojana_schemes yojana_schemes_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_schemes
    ADD CONSTRAINT yojana_schemes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: yojana_verified_people yojana_verified_people_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_people
    ADD CONSTRAINT yojana_verified_people_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: yojana_verified_relationships yojana_verified_relationships_applicant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_relationships
    ADD CONSTRAINT yojana_verified_relationships_applicant_id_fkey FOREIGN KEY (applicant_id) REFERENCES public.users(id);


--
-- Name: yojana_verified_relationships yojana_verified_relationships_beneficiary_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_relationships
    ADD CONSTRAINT yojana_verified_relationships_beneficiary_id_fkey FOREIGN KEY (beneficiary_id) REFERENCES public.yojana_verified_people(id);


--
-- Name: yojana_verified_relationships yojana_verified_relationships_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: ghhf_owner
--

ALTER TABLE ONLY public.yojana_verified_relationships
    ADD CONSTRAINT yojana_verified_relationships_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: SCHEMA ghhf_auth; Type: ACL; Schema: -; Owner: ghhf_auth_owner
--

GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_finance_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_broadcast_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO app_role;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_workspace_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_notification_owner;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_dashboard_reader;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_cms_draft119_writer;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_cms_media_writer;
GRANT USAGE ON SCHEMA ghhf_auth TO ghhf_cms_lifecycle_writer;


--
-- Name: SCHEMA ghhf_broadcast; Type: ACL; Schema: -; Owner: ghhf_broadcast_owner
--

GRANT USAGE ON SCHEMA ghhf_broadcast TO app_role;


--
-- Name: SCHEMA ghhf_finance; Type: ACL; Schema: -; Owner: ghhf_finance_owner
--

GRANT USAGE ON SCHEMA ghhf_finance TO app_role;


--
-- Name: SCHEMA ghhf_notification; Type: ACL; Schema: -; Owner: ghhf_owner
--

GRANT USAGE ON SCHEMA ghhf_notification TO app_role;
GRANT USAGE ON SCHEMA ghhf_notification TO ghhf_notification_owner;


--
-- Name: SCHEMA ghhf_withdraw; Type: ACL; Schema: -; Owner: ghhf_finance_owner
--

GRANT USAGE ON SCHEMA ghhf_withdraw TO app_role;


--
-- Name: SCHEMA ghhf_workspace; Type: ACL; Schema: -; Owner: ghhf_workspace_owner
--

GRANT USAGE ON SCHEMA ghhf_workspace TO app_role;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_dashboard_reader;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_cms_draft119_writer;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_cms_media_writer;
GRANT USAGE ON SCHEMA ghhf_workspace TO ghhf_cms_lifecycle_writer;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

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


--
-- Name: FUNCTION admin_profile_fund_balance(actor uuid, sid uuid, subject_id uuid); Type: ACL; Schema: ghhf_auth; Owner: ghhf_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.admin_profile_fund_balance(actor uuid, sid uuid, subject_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.admin_profile_fund_balance(actor uuid, sid uuid, subject_id uuid) TO app_role;


--
-- Name: SEQUENCE agent_number_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.agent_number_seq TO app_role;


--
-- Name: TABLE agent_profiles; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_profiles TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.agent_profiles TO app_role;
GRANT SELECT ON TABLE public.agent_profiles TO app_role_poster;


--
-- Name: COLUMN agent_profiles.user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(user_id) ON TABLE public.agent_profiles TO ghhf_finance_owner;


--
-- Name: COLUMN agent_profiles.parent_agent_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(parent_agent_id) ON TABLE public.agent_profiles TO ghhf_finance_owner;


--
-- Name: TABLE financial_collections; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.financial_collections TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.financial_collections TO app_role;
GRANT SELECT ON TABLE public.financial_collections TO app_role_poster;
GRANT SELECT ON TABLE public.financial_collections TO ghhf_notification_owner;


--
-- Name: COLUMN financial_collections.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_collections TO app_role_poster;


--
-- Name: COLUMN financial_collections.payer_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payer_id) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.amount; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(amount) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.category; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(category) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.payment_method; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_method) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.collected_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(collected_at) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.description; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(description) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.verified_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(verified_by) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.verified_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(verified_at) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.approved_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_by) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.approved_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_at) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.rejected_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(rejected_by) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.rejected_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(rejected_at) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.review_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(review_reason) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.payment_reference; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_reference) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: COLUMN financial_collections.cheque_cleared_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(cheque_cleared_at) ON TABLE public.financial_collections TO ghhf_finance_owner;


--
-- Name: TABLE financial_donations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT ALL ON TABLE public.financial_donations TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.financial_donations TO app_role;


--
-- Name: COLUMN financial_donations.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_donations TO app_role;


--
-- Name: COLUMN financial_donations.donor_user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(donor_user_id) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.donor_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(donor_name) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.amount; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(amount) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.purpose; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(purpose) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.payment_method; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_method) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.payment_reference; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_reference) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.donated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(donated_at) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.notes; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(notes) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.verified_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(verified_by) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.verified_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(verified_at) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.approved_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_by) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.approved_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_at) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.rejected_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(rejected_by) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.rejected_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(rejected_at) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.review_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(review_reason) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: COLUMN financial_donations.cheque_cleared_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(cheque_cleared_at) ON TABLE public.financial_donations TO ghhf_finance_owner;


--
-- Name: TABLE incentive_ledger; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.incentive_ledger TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.incentive_ledger TO app_role;
GRANT SELECT,INSERT ON TABLE public.incentive_ledger TO app_role_poster;


--
-- Name: COLUMN incentive_ledger.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.incentive_ledger TO app_role;


--
-- Name: SEQUENCE member_number_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.member_number_seq TO app_role;


--
-- Name: TABLE member_profiles; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.member_profiles TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.member_profiles TO app_role;
GRANT SELECT ON TABLE public.member_profiles TO app_role_poster;


--
-- Name: TABLE member_verifications; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.member_verifications TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.member_verifications TO app_role;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,REFERENCES ON TABLE public.users TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.users TO app_role;
GRANT SELECT ON TABLE public.users TO app_role_poster;


--
-- Name: COLUMN users.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.users TO ghhf_auth_owner;
GRANT SELECT(id) ON TABLE public.users TO ghhf_finance_owner;
GRANT SELECT(id) ON TABLE public.users TO ghhf_broadcast_owner;
GRANT SELECT(id) ON TABLE public.users TO ghhf_notification_owner;
GRANT SELECT(id) ON TABLE public.users TO ghhf_dashboard_reader;


--
-- Name: COLUMN users.full_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(full_name) ON TABLE public.users TO ghhf_auth_owner;
GRANT SELECT(full_name) ON TABLE public.users TO ghhf_finance_owner;


--
-- Name: COLUMN users.email; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(email) ON TABLE public.users TO ghhf_auth_owner;


--
-- Name: COLUMN users.password_hash; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(password_hash),UPDATE(password_hash) ON TABLE public.users TO ghhf_auth_owner;


--
-- Name: COLUMN users.role_code; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(role_code) ON TABLE public.users TO ghhf_auth_owner;
GRANT SELECT(role_code) ON TABLE public.users TO ghhf_finance_owner;
GRANT SELECT(role_code) ON TABLE public.users TO ghhf_broadcast_owner;


--
-- Name: COLUMN users.designation_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(designation_id) ON TABLE public.users TO ghhf_dashboard_reader;


--
-- Name: COLUMN users.active; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(active) ON TABLE public.users TO ghhf_auth_owner;
GRANT SELECT(active) ON TABLE public.users TO ghhf_finance_owner;
GRANT SELECT(active) ON TABLE public.users TO ghhf_broadcast_owner;


--
-- Name: COLUMN users.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.users TO ghhf_auth_owner;


--
-- Name: TABLE agent_member_directory; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_member_directory TO ghhf_finance_owner;


--
-- Name: FUNCTION agent_directory(actor uuid, sid uuid); Type: ACL; Schema: ghhf_auth; Owner: ghhf_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.agent_directory(actor uuid, sid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.agent_directory(actor uuid, sid uuid) TO app_role;
GRANT ALL ON FUNCTION ghhf_auth.agent_directory(actor uuid, sid uuid) TO ghhf_finance_owner;


--
-- Name: FUNCTION change_password(actor_id uuid, session_id uuid, current_password text, new_password text); Type: ACL; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.change_password(actor_id uuid, session_id uuid, current_password text, new_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.change_password(actor_id uuid, session_id uuid, current_password text, new_password text) TO app_role;


--
-- Name: FUNCTION login(login_email text, supplied_password text); Type: ACL; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.login(login_email text, supplied_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.login(login_email text, supplied_password text) TO app_role;


--
-- Name: FUNCTION logout(actor_id uuid, session_id uuid); Type: ACL; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.logout(actor_id uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.logout(actor_id uuid, session_id uuid) TO app_role;


--
-- Name: FUNCTION session_actor(actor_id uuid, session_id uuid); Type: ACL; Schema: ghhf_auth; Owner: ghhf_auth_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_finance_owner;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_broadcast_owner;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO app_role;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_workspace_owner;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_notification_owner;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_dashboard_reader;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_cms_draft119_writer;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_cms_media_writer;
GRANT ALL ON FUNCTION ghhf_auth.session_actor(actor_id uuid, session_id uuid) TO ghhf_cms_lifecycle_writer;


--
-- Name: FUNCTION sub_admin_history(actor uuid, sid uuid); Type: ACL; Schema: ghhf_auth; Owner: ghhf_owner
--

REVOKE ALL ON FUNCTION ghhf_auth.sub_admin_history(actor uuid, sid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_auth.sub_admin_history(actor uuid, sid uuid) TO app_role;


--
-- Name: FUNCTION claim_popup(actor uuid, session_id uuid, campaign uuid, include_fixtures boolean); Type: ACL; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

REVOKE ALL ON FUNCTION ghhf_broadcast.claim_popup(actor uuid, session_id uuid, campaign uuid, include_fixtures boolean) FROM PUBLIC;


--
-- Name: FUNCTION create_request(actor uuid, session_id uuid, title_arg text, purpose_arg text, description_arg text, amount_arg text, starts_arg timestamp with time zone, ends_arg timestamp with time zone); Type: ACL; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

REVOKE ALL ON FUNCTION ghhf_broadcast.create_request(actor uuid, session_id uuid, title_arg text, purpose_arg text, description_arg text, amount_arg text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_broadcast.create_request(actor uuid, session_id uuid, title_arg text, purpose_arg text, description_arg text, amount_arg text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) TO app_role;


--
-- Name: FUNCTION decide_request(actor uuid, session_id uuid, request_id_arg uuid, decision text, reason text, audience_arg text[], fund text, starts_arg timestamp with time zone, ends_arg timestamp with time zone); Type: ACL; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

REVOKE ALL ON FUNCTION ghhf_broadcast.decide_request(actor uuid, session_id uuid, request_id_arg uuid, decision text, reason text, audience_arg text[], fund text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_broadcast.decide_request(actor uuid, session_id uuid, request_id_arg uuid, decision text, reason text, audience_arg text[], fund text, starts_arg timestamp with time zone, ends_arg timestamp with time zone) TO app_role;


--
-- Name: FUNCTION tick_in_app(); Type: ACL; Schema: ghhf_broadcast; Owner: ghhf_broadcast_owner
--

REVOKE ALL ON FUNCTION ghhf_broadcast.tick_in_app() FROM PUBLIC;


--
-- Name: FUNCTION attach_collection_evidence(uuid, uuid, uuid, text, text, text, bytea); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.attach_collection_evidence(uuid, uuid, uuid, text, text, text, bytea) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_finance.attach_collection_evidence(uuid, uuid, uuid, text, text, text, bytea) TO app_role;


--
-- Name: FUNCTION attach_deposit_evidence(actor uuid, session_id uuid, agent uuid, deposit uuid, file_name text, media_type text, evidence_type text, content_bytes bytea); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.attach_deposit_evidence(actor uuid, session_id uuid, agent uuid, deposit uuid, file_name text, media_type text, evidence_type text, content_bytes bytea) FROM PUBLIC;


--
-- Name: FUNCTION attach_evidence(actor uuid, session_id uuid, kind text, record_id uuid, file_name text, media_type text, evidence_type text, content_bytes bytea); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.attach_evidence(actor uuid, session_id uuid, kind text, record_id uuid, file_name text, media_type text, evidence_type text, content_bytes bytea) FROM PUBLIC;


--
-- Name: FUNCTION authorize_agent_action(actor uuid, session_id uuid, permission text, agent uuid, allow_self boolean); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.authorize_agent_action(actor uuid, session_id uuid, permission text, agent uuid, allow_self boolean) FROM PUBLIC;


--
-- Name: FUNCTION change_custody(actor uuid, session_id uuid, agent uuid, collection uuid, exact_amount text, custody uuid); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.change_custody(actor uuid, session_id uuid, agent uuid, collection uuid, exact_amount text, custody uuid) FROM PUBLIC;


--
-- Name: FUNCTION change_pending_record(actor uuid, session_id uuid, kind text, record_id uuid, changes jsonb); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.change_pending_record(actor uuid, session_id uuid, kind text, record_id uuid, changes jsonb) FROM PUBLIC;


--
-- Name: FUNCTION classify_legacy_campaign(actor uuid, session_id uuid, campaign uuid, fund text, reason text); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.classify_legacy_campaign(actor uuid, session_id uuid, campaign uuid, fund text, reason text) FROM PUBLIC;


--
-- Name: FUNCTION review_deposit(actor uuid, session_id uuid, agent uuid, deposit uuid, reconcile boolean, cheque_confirmed boolean, review_reason text); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.review_deposit(actor uuid, session_id uuid, agent uuid, deposit uuid, reconcile boolean, cheque_confirmed boolean, review_reason text) FROM PUBLIC;


--
-- Name: FUNCTION review_record(actor uuid, session_id uuid, kind text, record_id uuid, action text, reason text, cheque_confirmed boolean); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.review_record(actor uuid, session_id uuid, kind text, record_id uuid, action text, reason text, cheque_confirmed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_finance.review_record(actor uuid, session_id uuid, kind text, record_id uuid, action text, reason text, cheque_confirmed boolean) TO app_role;


--
-- Name: FUNCTION set_employee_permission(actor uuid, session_id uuid, employee uuid, permission text, change_reason text, grant_permission boolean); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.set_employee_permission(actor uuid, session_id uuid, employee uuid, permission text, change_reason text, grant_permission boolean) FROM PUBLIC;


--
-- Name: FUNCTION submit_agent_collection(actor uuid, sid uuid, k text, b jsonb); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.submit_agent_collection(actor uuid, sid uuid, k text, b jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_finance.submit_agent_collection(actor uuid, sid uuid, k text, b jsonb) TO app_role;


--
-- Name: FUNCTION submit_deposit(actor uuid, session_id uuid, agent uuid, exact_amount text, method text, payment_ref text); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.submit_deposit(actor uuid, session_id uuid, agent uuid, exact_amount text, method text, payment_ref text) FROM PUBLIC;


--
-- Name: FUNCTION submit_record(actor uuid, session_id uuid, kind text, payload jsonb, request_key text, request_hash text); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.submit_record(actor uuid, session_id uuid, kind text, payload jsonb, request_key text, request_hash text) FROM PUBLIC;


--
-- Name: FUNCTION update_settings(actor uuid, session_id uuid, new_currency text, collection_cap numeric, donation_cap numeric, new_prefix text, disable_internal boolean); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.update_settings(actor uuid, session_id uuid, new_currency text, collection_cap numeric, donation_cap numeric, new_prefix text, disable_internal boolean) FROM PUBLIC;


--
-- Name: FUNCTION verify_collection(actor uuid, sid uuid, cid uuid, cleared boolean, attested boolean); Type: ACL; Schema: ghhf_finance; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_finance.verify_collection(actor uuid, sid uuid, cid uuid, cleared boolean, attested boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_finance.verify_collection(actor uuid, sid uuid, cid uuid, cleared boolean, attested boolean) TO app_role;


--
-- Name: FUNCTION dashboard_inbox(actor_arg uuid, session_arg uuid, include_arg boolean); Type: ACL; Schema: ghhf_notification; Owner: ghhf_notification_owner
--

REVOKE ALL ON FUNCTION ghhf_notification.dashboard_inbox(actor_arg uuid, session_arg uuid, include_arg boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_notification.dashboard_inbox(actor_arg uuid, session_arg uuid, include_arg boolean) TO app_role;


--
-- Name: FUNCTION inbox(uuid, uuid, boolean); Type: ACL; Schema: ghhf_notification; Owner: ghhf_owner
--

GRANT ALL ON FUNCTION ghhf_notification.inbox(uuid, uuid, boolean) TO app_role;


--
-- Name: FUNCTION mark(uuid, uuid, boolean, text, text[]); Type: ACL; Schema: ghhf_notification; Owner: ghhf_owner
--

GRANT ALL ON FUNCTION ghhf_notification.mark(uuid, uuid, boolean, text, text[]) TO app_role;


--
-- Name: FUNCTION bank_payload(p jsonb); Type: ACL; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_withdraw.bank_payload(p jsonb) FROM PUBLIC;


--
-- Name: FUNCTION enforce_owner_role(); Type: ACL; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_withdraw.enforce_owner_role() FROM PUBLIC;


--
-- Name: FUNCTION process(actor uuid, sid uuid, operation text, target uuid, p jsonb); Type: ACL; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_withdraw.process(actor uuid, sid uuid, operation text, target uuid, p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_withdraw.process(actor uuid, sid uuid, operation text, target uuid, p jsonb) TO app_role;


--
-- Name: FUNCTION validate_unverified_bank(p jsonb); Type: ACL; Schema: ghhf_withdraw; Owner: ghhf_finance_owner
--

REVOKE ALL ON FUNCTION ghhf_withdraw.validate_unverified_bank(p jsonb) FROM PUBLIC;


--
-- Name: TABLE admin_backup_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.admin_backup_records TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.admin_backup_records TO ghhf_dashboard_reader;


--
-- Name: FUNCTION admin_backup_records(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.admin_backup_records(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.admin_backup_records(uuid, uuid) TO app_role;


--
-- Name: FUNCTION agent_appointment_templates(actor uuid, session_id uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.agent_appointment_templates(actor uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.agent_appointment_templates(actor uuid, session_id uuid) TO app_role;


--
-- Name: FUNCTION agent_donation_file_count(actor uuid, session_id uuid, request_id uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.agent_donation_file_count(actor uuid, session_id uuid, request_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.agent_donation_file_count(actor uuid, session_id uuid, request_id uuid) TO app_role;


--
-- Name: TABLE agent_fund_transactions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_fund_transactions TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_fund_transactions TO ghhf_dashboard_reader;


--
-- Name: FUNCTION agent_fund_transactions(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.agent_fund_transactions(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.agent_fund_transactions(uuid, uuid) TO app_role;


--
-- Name: FUNCTION agent_id_card_templates(actor uuid, session_id uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.agent_id_card_templates(actor uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.agent_id_card_templates(actor uuid, session_id uuid) TO app_role;


--
-- Name: TABLE incentive_rules; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.incentive_rules TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.incentive_rules TO app_role;
GRANT SELECT ON TABLE public.incentive_rules TO app_role_poster;


--
-- Name: COLUMN incentive_rules.version; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(version) ON TABLE public.incentive_rules TO app_role;


--
-- Name: TABLE incentive_wallets; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.incentive_wallets TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.incentive_wallets TO app_role;
GRANT SELECT,INSERT,UPDATE ON TABLE public.incentive_wallets TO app_role_poster;


--
-- Name: TABLE withdrawal_requests; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,REFERENCES ON TABLE public.withdrawal_requests TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.withdrawal_requests TO app_role;
GRANT SELECT ON TABLE public.withdrawal_requests TO app_role_poster;


--
-- Name: COLUMN withdrawal_requests.sub_agent_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(sub_agent_id) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_agent_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(parent_agent_id) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.requested_amount; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(requested_amount) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.currency; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(currency) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(reason) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(status),UPDATE(status) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.pan_card_document_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(pan_card_document_id) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.aadhaar_card_document_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(aadhaar_card_document_id) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.bank_account_document_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(bank_account_document_id) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.bank_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(bank_name),UPDATE(bank_name) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.bank_branch; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(bank_branch),UPDATE(bank_branch) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.account_holder_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(account_holder_name),UPDATE(account_holder_name) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.account_number; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(account_number),UPDATE(account_number) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.ifsc_code; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(ifsc_code),UPDATE(ifsc_code) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_agent_reviewed_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(parent_agent_reviewed_by) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_agent_reviewed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(parent_agent_reviewed_at) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_agent_review_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(parent_agent_review_reason) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.admin_reviewed_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(admin_reviewed_by) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.admin_reviewed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(admin_reviewed_at) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.admin_review_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(admin_review_reason) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_final_approved_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(parent_final_approved_by) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_final_approved_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(parent_final_approved_at) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.parent_final_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(parent_final_reason) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.paid_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(paid_by) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.paid_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(paid_at) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.payment_reference; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_reference) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.payment_method; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_method) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.payment_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(payment_evidence) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.bank_warning; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(bank_warning) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.correction_required; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(correction_required) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_requests.correction_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(correction_reason) ON TABLE public.withdrawal_requests TO ghhf_finance_owner;


--
-- Name: TABLE agent_sub_agent_directory; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_sub_agent_directory TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_sub_agent_directory TO ghhf_dashboard_reader;


--
-- Name: FUNCTION agent_sub_agent_directory(actor uuid, session_id uuid, target uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.agent_sub_agent_directory(actor uuid, session_id uuid, target uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.agent_sub_agent_directory(actor uuid, session_id uuid, target uuid) TO app_role;


--
-- Name: FUNCTION attendance_evidence_file(actor uuid, session_id uuid, target uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.attendance_evidence_file(actor uuid, session_id uuid, target uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.attendance_evidence_file(actor uuid, session_id uuid, target uuid) TO app_role;


--
-- Name: FUNCTION benefit_evidence(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.benefit_evidence(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.benefit_evidence(uuid, uuid) TO app_role;


--
-- Name: FUNCTION broadcast_deliveries(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_deliveries(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.broadcast_deliveries(uuid, uuid) TO app_role;


--
-- Name: FUNCTION broadcast_jobs(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_jobs(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.broadcast_jobs(uuid, uuid) TO app_role;


--
-- Name: FUNCTION broadcast_message_templates(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_message_templates(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.broadcast_message_templates(uuid, uuid) TO app_role;


--
-- Name: FUNCTION broadcast_settings(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.broadcast_settings(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.broadcast_settings(uuid, uuid) TO app_role;


--
-- Name: FUNCTION campaign_classification_history(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.campaign_classification_history(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.campaign_classification_history(uuid, uuid) TO app_role;


--
-- Name: FUNCTION campaign_popup_history(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.campaign_popup_history(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.campaign_popup_history(uuid, uuid) TO app_role;


--
-- Name: FUNCTION cms_media_change(actor uuid, sid uuid, target uuid, heading text, descr text, alt text, cat text, vis text, retire boolean); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_cms_lifecycle_writer
--

REVOKE ALL ON FUNCTION ghhf_workspace.cms_media_change(actor uuid, sid uuid, target uuid, heading text, descr text, alt text, cat text, vis text, retire boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.cms_media_change(actor uuid, sid uuid, target uuid, heading text, descr text, alt text, cat text, vis text, retire boolean) TO app_role;


--
-- Name: TABLE workspace_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.workspace_records TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.workspace_records TO app_role;
GRANT SELECT ON TABLE public.workspace_records TO ghhf_workspace_owner;
GRANT SELECT ON TABLE public.workspace_records TO ghhf_notification_owner;
GRANT SELECT ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;
GRANT SELECT ON TABLE public.workspace_records TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_records.module_key; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(module_key) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.title; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(title),UPDATE(title) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.payload; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(payload),UPDATE(payload) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(status) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;
GRANT UPDATE(status) ON TABLE public.workspace_records TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_records.owner; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(owner) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.due_date; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(due_date),UPDATE(due_date) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.starts_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(starts_at),UPDATE(starts_at) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.ends_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(ends_at),UPDATE(ends_at) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.created_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(created_by) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;


--
-- Name: COLUMN workspace_records.updated_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(updated_by),UPDATE(updated_by) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;
GRANT UPDATE(updated_by) ON TABLE public.workspace_records TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_records.submitted_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(submitted_at) ON TABLE public.workspace_records TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_records.approved_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_at) ON TABLE public.workspace_records TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_records.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.workspace_records TO ghhf_cms_draft119_writer;
GRANT UPDATE(updated_at) ON TABLE public.workspace_records TO ghhf_cms_lifecycle_writer;


--
-- Name: FUNCTION cms_transition(actor uuid, sid uuid, target uuid, expected timestamp with time zone, op text, note text); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_cms_lifecycle_writer
--

REVOKE ALL ON FUNCTION ghhf_workspace.cms_transition(actor uuid, sid uuid, target uuid, expected timestamp with time zone, op text, note text) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.cms_transition(actor uuid, sid uuid, target uuid, expected timestamp with time zone, op text, note text) TO app_role;


--
-- Name: FUNCTION death_claims(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.death_claims(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.death_claims(uuid, uuid) TO app_role;


--
-- Name: TABLE donation_broadcast_audit; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.donation_broadcast_audit TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.donation_broadcast_audit TO ghhf_dashboard_reader;
GRANT INSERT ON TABLE public.donation_broadcast_audit TO ghhf_broadcast_owner;


--
-- Name: FUNCTION donation_broadcast_audit(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.donation_broadcast_audit(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.donation_broadcast_audit(uuid, uuid) TO app_role;


--
-- Name: TABLE donation_request_files; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.donation_request_files TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.donation_request_files TO ghhf_dashboard_reader;


--
-- Name: COLUMN donation_request_files.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.donation_request_files TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_request_files.request_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(request_id) ON TABLE public.donation_request_files TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_request_files.is_campaign_image; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(is_campaign_image) ON TABLE public.donation_request_files TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_request_files.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.donation_request_files TO ghhf_broadcast_owner;


--
-- Name: FUNCTION donation_request_files(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.donation_request_files(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.donation_request_files(uuid, uuid) TO app_role;


--
-- Name: TABLE employee_attendance; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_attendance TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_attendance TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_attendance(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_attendance(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_attendance(uuid, uuid) TO app_role;


--
-- Name: FUNCTION employee_attendance_evidence(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_attendance_evidence(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_attendance_evidence(uuid, uuid) TO app_role;


--
-- Name: FUNCTION employee_documents(actor uuid, session_id uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_documents(actor uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_documents(actor uuid, session_id uuid) TO app_role;


--
-- Name: FUNCTION employee_incentive_records(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_incentive_records(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_incentive_records(uuid, uuid) TO app_role;


--
-- Name: TABLE employee_leave_allocations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_leave_allocations TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_leave_allocations TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_leave_allocations(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_allocations(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_leave_allocations(uuid, uuid) TO app_role;


--
-- Name: TABLE employee_leave_policies; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_leave_policies TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_leave_policies TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_leave_policies(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_policies(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_leave_policies(uuid, uuid) TO app_role;


--
-- Name: TABLE employee_leave_requests; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_leave_requests TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_leave_requests TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_leave_requests(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_requests(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_leave_requests(uuid, uuid) TO app_role;


--
-- Name: TABLE employee_leave_types; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_leave_types TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_leave_types TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_leave_types(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_leave_types(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_leave_types(uuid, uuid) TO app_role;


--
-- Name: FUNCTION employee_own_incentives(actor uuid, session_id uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_own_incentives(actor uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_own_incentives(actor uuid, session_id uuid) TO app_role;


--
-- Name: TABLE employee_salary_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_salary_records TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_salary_records TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_salary_records(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_salary_records(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_salary_records(uuid, uuid) TO app_role;


--
-- Name: FUNCTION employee_task_updates(actor uuid, session_id uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_task_updates(actor uuid, session_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_task_updates(actor uuid, session_id uuid) TO app_role;


--
-- Name: TABLE employee_tasks; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_tasks TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_tasks TO ghhf_dashboard_reader;


--
-- Name: FUNCTION employee_tasks(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_tasks(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_tasks(uuid, uuid) TO app_role;


--
-- Name: FUNCTION employee_work_report_evidence(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.employee_work_report_evidence(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.employee_work_report_evidence(uuid, uuid) TO app_role;


--
-- Name: TABLE his_benefit_rules; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.his_benefit_rules TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.his_benefit_rules TO ghhf_dashboard_reader;


--
-- Name: FUNCTION his_benefit_rules(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.his_benefit_rules(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.his_benefit_rules(uuid, uuid) TO app_role;


--
-- Name: TABLE his_claim_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.his_claim_history TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.his_claim_history TO ghhf_dashboard_reader;


--
-- Name: FUNCTION his_claim_history(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.his_claim_history(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.his_claim_history(uuid, uuid) TO app_role;


--
-- Name: FUNCTION history(actor uuid, session_id uuid, module_arg text, record_arg uuid, include_fixtures boolean); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_workspace_owner
--

REVOKE ALL ON FUNCTION ghhf_workspace.history(actor uuid, session_id uuid, module_arg text, record_arg uuid, include_fixtures boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.history(actor uuid, session_id uuid, module_arg text, record_arg uuid, include_fixtures boolean) TO app_role;


--
-- Name: FUNCTION internal_broadcast_control(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.internal_broadcast_control(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.internal_broadcast_control(uuid, uuid) TO app_role;


--
-- Name: TABLE permission_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.permission_history TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.permission_history TO ghhf_dashboard_reader;


--
-- Name: FUNCTION permission_history(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.permission_history(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.permission_history(uuid, uuid) TO app_role;


--
-- Name: FUNCTION records(actor uuid, session_id uuid, module_arg text, record_arg uuid, search_arg text, status_arg text, limit_arg integer, offset_arg bigint, include_fixtures boolean); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_workspace_owner
--

REVOKE ALL ON FUNCTION ghhf_workspace.records(actor uuid, session_id uuid, module_arg text, record_arg uuid, search_arg text, status_arg text, limit_arg integer, offset_arg bigint, include_fixtures boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.records(actor uuid, session_id uuid, module_arg text, record_arg uuid, search_arg text, status_arg text, limit_arg integer, offset_arg bigint, include_fixtures boolean) TO app_role;


--
-- Name: FUNCTION save_cms_draft(actor uuid, sid uuid, target uuid, expected timestamp with time zone, heading text, doc jsonb, due date, starts timestamp with time zone, ends timestamp with time zone); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_cms_draft119_writer
--

REVOKE ALL ON FUNCTION ghhf_workspace.save_cms_draft(actor uuid, sid uuid, target uuid, expected timestamp with time zone, heading text, doc jsonb, due date, starts timestamp with time zone, ends timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.save_cms_draft(actor uuid, sid uuid, target uuid, expected timestamp with time zone, heading text, doc jsonb, due date, starts timestamp with time zone, ends timestamp with time zone) TO app_role;


--
-- Name: FUNCTION scope(actor uuid, session_id uuid, module_arg text); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_workspace_owner
--

REVOKE ALL ON FUNCTION ghhf_workspace.scope(actor uuid, session_id uuid, module_arg text) FROM PUBLIC;


--
-- Name: FUNCTION store_cms_media(actor uuid, sid uuid, fname text, mime text, bytes bytea); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_cms_media_writer
--

REVOKE ALL ON FUNCTION ghhf_workspace.store_cms_media(actor uuid, sid uuid, fname text, mime text, bytes bytea) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.store_cms_media(actor uuid, sid uuid, fname text, mime text, bytes bytea) TO app_role;


--
-- Name: TABLE workspace_closure_policies; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.workspace_closure_policies TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.workspace_closure_policies TO ghhf_dashboard_reader;


--
-- Name: FUNCTION workspace_closure_policies(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.workspace_closure_policies(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.workspace_closure_policies(uuid, uuid) TO app_role;


--
-- Name: TABLE workspace_media; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.workspace_media TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.workspace_media TO ghhf_dashboard_reader;


--
-- Name: COLUMN workspace_media.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.workspace_media TO ghhf_cms_draft119_writer;
GRANT SELECT(id) ON TABLE public.workspace_media TO ghhf_cms_media_writer;
GRANT SELECT(id) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.module_key; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(module_key) ON TABLE public.workspace_media TO ghhf_cms_draft119_writer;
GRANT SELECT(module_key),INSERT(module_key) ON TABLE public.workspace_media TO ghhf_cms_media_writer;
GRANT SELECT(module_key) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.original_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(original_name),INSERT(original_name) ON TABLE public.workspace_media TO ghhf_cms_media_writer;


--
-- Name: COLUMN workspace_media.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(mime_type) ON TABLE public.workspace_media TO ghhf_cms_draft119_writer;
GRANT SELECT(mime_type),INSERT(mime_type) ON TABLE public.workspace_media TO ghhf_cms_media_writer;
GRANT SELECT(mime_type) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.file_data; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(file_data) ON TABLE public.workspace_media TO ghhf_cms_media_writer;


--
-- Name: COLUMN workspace_media.file_size; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(file_size),INSERT(file_size) ON TABLE public.workspace_media TO ghhf_cms_media_writer;


--
-- Name: COLUMN workspace_media.sha256; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(sha256),INSERT(sha256) ON TABLE public.workspace_media TO ghhf_cms_media_writer;


--
-- Name: COLUMN workspace_media.uploaded_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(uploaded_by) ON TABLE public.workspace_media TO ghhf_cms_media_writer;


--
-- Name: COLUMN workspace_media.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.workspace_media TO ghhf_cms_media_writer;


--
-- Name: COLUMN workspace_media.title; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(title) ON TABLE public.workspace_media TO ghhf_cms_draft119_writer;
GRANT SELECT(title),UPDATE(title) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.description; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(description),UPDATE(description) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.alt_text; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(alt_text),UPDATE(alt_text) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.category; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(category),UPDATE(category) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.visibility; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(visibility) ON TABLE public.workspace_media TO ghhf_cms_draft119_writer;
GRANT SELECT(visibility),UPDATE(visibility) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_media.archived_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(archived_at) ON TABLE public.workspace_media TO ghhf_cms_draft119_writer;
GRANT SELECT(archived_at) ON TABLE public.workspace_media TO ghhf_cms_media_writer;
GRANT SELECT(archived_at),UPDATE(archived_at) ON TABLE public.workspace_media TO ghhf_cms_lifecycle_writer;


--
-- Name: FUNCTION workspace_media(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.workspace_media(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.workspace_media(uuid, uuid) TO app_role;


--
-- Name: FUNCTION yojana_allocations(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.yojana_allocations(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.yojana_allocations(uuid, uuid) TO app_role;


--
-- Name: TABLE yojana_campaigns; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_campaigns TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.yojana_campaigns TO ghhf_dashboard_reader;


--
-- Name: FUNCTION yojana_campaigns(uuid, uuid); Type: ACL; Schema: ghhf_workspace; Owner: ghhf_dashboard_reader
--

REVOKE ALL ON FUNCTION ghhf_workspace.yojana_campaigns(uuid, uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION ghhf_workspace.yojana_campaigns(uuid, uuid) TO app_role;


--
-- Name: FUNCTION pg_control_system(OUT pg_control_version integer, OUT catalog_version_no integer, OUT system_identifier bigint, OUT pg_control_last_modified timestamp with time zone); Type: ACL; Schema: pg_catalog; Owner: ghhf_owner
--

-- Managed provider disallows grants on built-in control functions; not needed by the HTTP runtime.


--
-- Name: FUNCTION is_collection_image(mime text, content bytea); Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT ALL ON FUNCTION public.is_collection_image(mime text, content bytea) TO ghhf_finance_owner;


--
-- Name: FUNCTION process_incentive_calculation(p_queue_id uuid); Type: ACL; Schema: public; Owner: ghhf_owner
--

REVOKE ALL ON FUNCTION public.process_incentive_calculation(p_queue_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.process_incentive_calculation(p_queue_id uuid) TO ghhf_finance_owner;
GRANT ALL ON FUNCTION public.process_incentive_calculation(p_queue_id uuid) TO app_role_poster;


--
-- Name: FUNCTION qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean); Type: ACL; Schema: public; Owner: ghhf_owner
--

REVOKE ALL ON FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) TO ghhf_broadcast_owner;
GRANT ALL ON FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) TO app_role;
GRANT ALL ON FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) TO ghhf_workspace_owner;
GRANT ALL ON FUNCTION public.qa_fixture_visible(entity_type text, entity_id uuid, explicitly_include boolean) TO ghhf_notification_owner;


--
-- Name: FUNCTION release_withdrawal_balance(); Type: ACL; Schema: public; Owner: app_role_poster
--

REVOKE ALL ON FUNCTION public.release_withdrawal_balance() FROM PUBLIC;


--
-- Name: FUNCTION reserve_withdrawal_balance(); Type: ACL; Schema: public; Owner: app_role_poster
--

REVOKE ALL ON FUNCTION public.reserve_withdrawal_balance() FROM PUBLIC;


--
-- Name: TABLE agent_account_config; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_account_config TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_account_config TO app_role;


--
-- Name: COLUMN agent_account_config.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.agent_account_config TO app_role;


--
-- Name: TABLE agent_bank_details; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_bank_details TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_bank_details TO app_role;


--
-- Name: TABLE agent_collection_photo_intake; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_collection_photo_intake TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.agent_collection_photo_intake TO app_role;


--
-- Name: COLUMN agent_collection_photo_intake.collection_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(collection_id) ON TABLE public.agent_collection_photo_intake TO ghhf_finance_owner;


--
-- Name: COLUMN agent_collection_photo_intake.uploaded_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(uploaded_by) ON TABLE public.agent_collection_photo_intake TO ghhf_finance_owner;


--
-- Name: COLUMN agent_collection_photo_intake.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(mime_type) ON TABLE public.agent_collection_photo_intake TO ghhf_finance_owner;


--
-- Name: COLUMN agent_collection_photo_intake.file_data; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(file_data) ON TABLE public.agent_collection_photo_intake TO ghhf_finance_owner;


--
-- Name: COLUMN agent_collection_photo_intake.sha256; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(sha256) ON TABLE public.agent_collection_photo_intake TO ghhf_finance_owner;


--
-- Name: TABLE agent_custody_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.agent_custody_records TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.agent_custody_records TO app_role;


--
-- Name: COLUMN agent_custody_records.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.agent_custody_records TO ghhf_finance_owner;


--
-- Name: COLUMN agent_custody_records.confirmed_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(confirmed_by) ON TABLE public.agent_custody_records TO ghhf_finance_owner;


--
-- Name: COLUMN agent_custody_records.confirmed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(confirmed_at) ON TABLE public.agent_custody_records TO ghhf_finance_owner;


--
-- Name: TABLE agent_levels; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_levels TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_levels TO app_role;


--
-- Name: COLUMN agent_levels.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.agent_levels TO app_role;


--
-- Name: TABLE areas; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.areas TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.areas TO app_role;


--
-- Name: COLUMN areas.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.areas TO app_role;


--
-- Name: TABLE agent_dashboard_summary; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_dashboard_summary TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_dashboard_summary TO app_role;


--
-- Name: TABLE agent_deposit_allocations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.agent_deposit_allocations TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_deposit_allocations TO app_role;


--
-- Name: TABLE agent_deposit_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.agent_deposit_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposit_evidence.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.agent_deposit_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposit_evidence.deposit_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(deposit_id) ON TABLE public.agent_deposit_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposit_evidence.evidence_kind; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(evidence_kind) ON TABLE public.agent_deposit_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposit_evidence.original_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(original_name) ON TABLE public.agent_deposit_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposit_evidence.sha256; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(sha256) ON TABLE public.agent_deposit_evidence TO ghhf_finance_owner;


--
-- Name: TABLE agent_deposits; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.agent_deposits TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_deposits TO app_role;
GRANT SELECT ON TABLE public.agent_deposits TO ghhf_notification_owner;


--
-- Name: COLUMN agent_deposits.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.agent_deposits TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposits.verified_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(verified_by) ON TABLE public.agent_deposits TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposits.reconciled_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(reconciled_at) ON TABLE public.agent_deposits TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposits.reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(reason) ON TABLE public.agent_deposits TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposits.cheque_cleared_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(cheque_cleared_at) ON TABLE public.agent_deposits TO ghhf_finance_owner;


--
-- Name: COLUMN agent_deposits.reconciled_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(reconciled_by) ON TABLE public.agent_deposits TO ghhf_finance_owner;


--
-- Name: TABLE agent_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_documents TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_documents TO app_role;


--
-- Name: COLUMN agent_documents.agent_user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(agent_user_id) ON TABLE public.agent_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN agent_documents.document_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(document_type) ON TABLE public.agent_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN agent_documents.template_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(template_id) ON TABLE public.agent_documents TO ghhf_dashboard_reader;


--
-- Name: TABLE agent_fund_accounts; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_fund_accounts TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.agent_fund_accounts TO app_role;


--
-- Name: TABLE agent_fund_reconciliations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_fund_reconciliations TO ghhf_finance_owner;


--
-- Name: TABLE agent_level_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.agent_level_history TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.agent_level_history TO app_role;


--
-- Name: TABLE audit_logs; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.audit_logs TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.audit_logs TO app_role;
GRANT SELECT ON TABLE public.audit_logs TO app_role_poster;
GRANT SELECT ON TABLE public.audit_logs TO ghhf_notification_owner;


--
-- Name: COLUMN audit_logs.actor_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(actor_id) ON TABLE public.audit_logs TO ghhf_auth_owner;
GRANT INSERT(actor_id) ON TABLE public.audit_logs TO ghhf_finance_owner;
GRANT INSERT(actor_id) ON TABLE public.audit_logs TO ghhf_broadcast_owner;
GRANT INSERT(actor_id) ON TABLE public.audit_logs TO ghhf_cms_media_writer;
GRANT INSERT(actor_id) ON TABLE public.audit_logs TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN audit_logs.action; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(action) ON TABLE public.audit_logs TO ghhf_auth_owner;
GRANT INSERT(action) ON TABLE public.audit_logs TO ghhf_finance_owner;
GRANT INSERT(action) ON TABLE public.audit_logs TO ghhf_broadcast_owner;
GRANT INSERT(action) ON TABLE public.audit_logs TO ghhf_cms_media_writer;
GRANT INSERT(action) ON TABLE public.audit_logs TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN audit_logs.entity_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(entity_type) ON TABLE public.audit_logs TO ghhf_finance_owner;
GRANT INSERT(entity_type) ON TABLE public.audit_logs TO ghhf_broadcast_owner;
GRANT INSERT(entity_type) ON TABLE public.audit_logs TO ghhf_cms_media_writer;
GRANT INSERT(entity_type) ON TABLE public.audit_logs TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN audit_logs.entity_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(entity_id) ON TABLE public.audit_logs TO ghhf_finance_owner;
GRANT INSERT(entity_id) ON TABLE public.audit_logs TO ghhf_broadcast_owner;
GRANT INSERT(entity_id) ON TABLE public.audit_logs TO ghhf_cms_media_writer;
GRANT INSERT(entity_id) ON TABLE public.audit_logs TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN audit_logs.metadata; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(metadata) ON TABLE public.audit_logs TO ghhf_auth_owner;
GRANT INSERT(metadata) ON TABLE public.audit_logs TO ghhf_finance_owner;
GRANT INSERT(metadata) ON TABLE public.audit_logs TO ghhf_broadcast_owner;
GRANT INSERT(metadata) ON TABLE public.audit_logs TO ghhf_cms_media_writer;
GRANT INSERT(metadata) ON TABLE public.audit_logs TO ghhf_cms_lifecycle_writer;


--
-- Name: SEQUENCE audit_logs_id_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_auth_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_finance_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_broadcast_owner;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO app_role;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_cms_media_writer;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_cms_lifecycle_writer;


--
-- Name: TABLE benefit_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.benefit_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN benefit_evidence.claim_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(claim_id) ON TABLE public.benefit_evidence TO ghhf_dashboard_reader;


--
-- Name: TABLE broadcast_deliveries; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.broadcast_deliveries TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.broadcast_deliveries TO ghhf_finance_owner;


--
-- Name: COLUMN broadcast_deliveries.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.job_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(job_id) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.campaign_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(campaign_id) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(user_id) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.channel; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(channel) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(status) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.provider_code; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(provider_code) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.attempt_count; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(attempt_count) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.error_message; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(error_message) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.delivered_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(delivered_at) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_deliveries.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.broadcast_deliveries TO ghhf_dashboard_reader;


--
-- Name: TABLE broadcast_delivery_attempts; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT ON TABLE public.broadcast_delivery_attempts TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.broadcast_delivery_attempts TO ghhf_finance_owner;


--
-- Name: SEQUENCE broadcast_delivery_attempts_id_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.broadcast_delivery_attempts_id_seq TO ghhf_broadcast_owner;


--
-- Name: TABLE broadcast_jobs; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.broadcast_jobs TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.broadcast_jobs TO ghhf_finance_owner;


--
-- Name: COLUMN broadcast_jobs.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.campaign_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(campaign_id) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.channel; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(channel) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.scheduled_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(scheduled_at) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.broadcast_jobs TO ghhf_broadcast_owner;
GRANT SELECT(status) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.attempts; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(attempts) ON TABLE public.broadcast_jobs TO ghhf_broadcast_owner;
GRANT SELECT(attempts) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.locked_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(locked_at) ON TABLE public.broadcast_jobs TO ghhf_broadcast_owner;


--
-- Name: COLUMN broadcast_jobs.last_error; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(last_error) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.completed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(completed_at) ON TABLE public.broadcast_jobs TO ghhf_broadcast_owner;
GRANT SELECT(completed_at) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.broadcast_jobs TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_jobs.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.broadcast_jobs TO ghhf_broadcast_owner;


--
-- Name: TABLE broadcast_message_templates; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.broadcast_message_templates TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.broadcast_message_templates TO ghhf_finance_owner;


--
-- Name: COLUMN broadcast_message_templates.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.template_key; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(template_key) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.version; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(version) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.channel; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(channel) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.subject; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(subject) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.body; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(body) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.active; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(active) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.created_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_by) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.approved_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(approved_by) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.approved_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(approved_at) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_message_templates.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.broadcast_message_templates TO ghhf_dashboard_reader;


--
-- Name: TABLE broadcast_settings; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.broadcast_settings TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.broadcast_settings TO ghhf_finance_owner;


--
-- Name: COLUMN broadcast_settings.setting_key; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(setting_key) ON TABLE public.broadcast_settings TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_settings.setting_value; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(setting_value) ON TABLE public.broadcast_settings TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_settings.updated_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(updated_by) ON TABLE public.broadcast_settings TO ghhf_dashboard_reader;


--
-- Name: COLUMN broadcast_settings.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(updated_at) ON TABLE public.broadcast_settings TO ghhf_dashboard_reader;


--
-- Name: TABLE campaign_classification_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.campaign_classification_history TO ghhf_finance_owner;


--
-- Name: COLUMN campaign_classification_history.campaign_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(campaign_id) ON TABLE public.campaign_classification_history TO ghhf_dashboard_reader;


--
-- Name: COLUMN campaign_classification_history.actor_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(actor_id) ON TABLE public.campaign_classification_history TO ghhf_dashboard_reader;


--
-- Name: COLUMN campaign_classification_history.reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(reason) ON TABLE public.campaign_classification_history TO ghhf_dashboard_reader;


--
-- Name: COLUMN campaign_classification_history.classified_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(classified_at) ON TABLE public.campaign_classification_history TO ghhf_dashboard_reader;


--
-- Name: TABLE campaign_popup_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.campaign_popup_history TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.campaign_popup_history TO ghhf_finance_owner;


--
-- Name: COLUMN campaign_popup_history.campaign_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(campaign_id) ON TABLE public.campaign_popup_history TO ghhf_dashboard_reader;


--
-- Name: COLUMN campaign_popup_history.user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(user_id) ON TABLE public.campaign_popup_history TO ghhf_dashboard_reader;


--
-- Name: COLUMN campaign_popup_history.last_displayed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(last_displayed_at) ON TABLE public.campaign_popup_history TO ghhf_broadcast_owner;
GRANT SELECT(last_displayed_at) ON TABLE public.campaign_popup_history TO ghhf_dashboard_reader;


--
-- Name: COLUMN campaign_popup_history.display_count; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(display_count) ON TABLE public.campaign_popup_history TO ghhf_broadcast_owner;
GRANT SELECT(display_count) ON TABLE public.campaign_popup_history TO ghhf_dashboard_reader;


--
-- Name: TABLE campaign_recipients; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.campaign_recipients TO ghhf_finance_owner;


--
-- Name: TABLE cms_published_media_v1; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.cms_published_media_v1 TO app_role;


--
-- Name: TABLE collection_payer_photos; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.collection_payer_photos TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.collection_payer_photos TO app_role;


--
-- Name: COLUMN collection_payer_photos.collection_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(collection_id) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: COLUMN collection_payer_photos.payer_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(payer_id) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: COLUMN collection_payer_photos.source_kyc_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(source_kyc_id) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: COLUMN collection_payer_photos.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(mime_type) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: COLUMN collection_payer_photos.file_data; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(file_data) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: COLUMN collection_payer_photos.sha256; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(sha256) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: COLUMN collection_payer_photos.verified_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(verified_by) ON TABLE public.collection_payer_photos TO ghhf_finance_owner;


--
-- Name: TABLE collection_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.collection_records TO ghhf_finance_owner;


--
-- Name: TABLE death_claim_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.death_claim_documents TO ghhf_finance_owner;


--
-- Name: TABLE death_claim_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.death_claim_history TO ghhf_finance_owner;


--
-- Name: TABLE death_claims; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.death_claims TO ghhf_finance_owner;


--
-- Name: COLUMN death_claims.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.application_reference; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(application_reference) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.requester_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(requester_id) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.requester_role; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(requester_role) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.deceased_user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(deceased_user_id) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.death_date; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(death_date) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.is_late; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(is_late) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(status) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.current_holder_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(current_holder_id) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.current_holder_role; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(current_holder_role) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(updated_at) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.form_details; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(form_details) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: COLUMN death_claims.assigned_agent_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(assigned_agent_id) ON TABLE public.death_claims TO ghhf_dashboard_reader;


--
-- Name: TABLE death_verification_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.death_verification_records TO ghhf_finance_owner;


--
-- Name: TABLE designations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.designations TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.designations TO app_role;


--
-- Name: COLUMN designations.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.designations TO ghhf_dashboard_reader;


--
-- Name: COLUMN designations.name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(name) ON TABLE public.designations TO ghhf_dashboard_reader;


--
-- Name: COLUMN designations.active; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(active) ON TABLE public.designations TO ghhf_dashboard_reader;


--
-- Name: TABLE document_templates; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.document_templates TO ghhf_finance_owner;


--
-- Name: COLUMN document_templates.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN document_templates.document_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(document_type) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN document_templates.version; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(version) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN document_templates.template_html; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(template_html) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN document_templates.template_css; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(template_css) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN document_templates.placeholders; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(placeholders) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: COLUMN document_templates.is_draft; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(is_draft) ON TABLE public.document_templates TO ghhf_dashboard_reader;


--
-- Name: SEQUENCE donation_broadcast_audit_id_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.donation_broadcast_audit_id_seq TO ghhf_broadcast_owner;


--
-- Name: TABLE donation_campaigns; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.donation_campaigns TO ghhf_broadcast_owner;
GRANT ALL ON TABLE public.donation_campaigns TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.donation_campaigns TO app_role;
GRANT SELECT ON TABLE public.donation_campaigns TO ghhf_notification_owner;


--
-- Name: COLUMN donation_campaigns.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.donation_campaigns TO ghhf_finance_owner;
GRANT UPDATE(id) ON TABLE public.donation_campaigns TO app_role;


--
-- Name: COLUMN donation_campaigns.starts_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(starts_at) ON TABLE public.donation_campaigns TO ghhf_finance_owner;


--
-- Name: COLUMN donation_campaigns.ends_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(ends_at) ON TABLE public.donation_campaigns TO ghhf_finance_owner;


--
-- Name: COLUMN donation_campaigns.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(status) ON TABLE public.donation_campaigns TO ghhf_finance_owner;
GRANT UPDATE(status) ON TABLE public.donation_campaigns TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_campaigns.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.donation_campaigns TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_campaigns.fund_classification; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(fund_classification),UPDATE(fund_classification) ON TABLE public.donation_campaigns TO ghhf_finance_owner;


--
-- Name: TABLE donation_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.donation_records TO ghhf_finance_owner;


--
-- Name: TABLE donation_requests; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.donation_requests TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.donation_requests TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.donation_requests TO app_role;
GRANT SELECT ON TABLE public.donation_requests TO ghhf_notification_owner;


--
-- Name: COLUMN donation_requests.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.donation_requests TO ghhf_dashboard_reader;


--
-- Name: COLUMN donation_requests.requester_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(requester_id) ON TABLE public.donation_requests TO ghhf_dashboard_reader;


--
-- Name: COLUMN donation_requests.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.submitted_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(submitted_at) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.approved_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_by) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.approved_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(approved_at) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.rejected_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(rejected_by) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.rejected_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(rejected_at) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.decision_reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(decision_reason) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.campaign_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(campaign_id) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: COLUMN donation_requests.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.donation_requests TO ghhf_broadcast_owner;


--
-- Name: TABLE employee_attendance_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_attendance_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN employee_attendance_evidence.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.employee_attendance_evidence TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_attendance_evidence.attendance_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(attendance_id) ON TABLE public.employee_attendance_evidence TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_attendance_evidence.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(mime_type) ON TABLE public.employee_attendance_evidence TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_attendance_evidence.uploaded_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(uploaded_at) ON TABLE public.employee_attendance_evidence TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_attendance_evidence.content; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(content) ON TABLE public.employee_attendance_evidence TO ghhf_dashboard_reader;


--
-- Name: TABLE employee_attendance_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_attendance_history TO ghhf_finance_owner;


--
-- Name: TABLE employee_departments; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_departments TO ghhf_finance_owner;


--
-- Name: TABLE employee_document_versions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_document_versions TO ghhf_finance_owner;


--
-- Name: TABLE employee_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_documents TO ghhf_finance_owner;


--
-- Name: COLUMN employee_documents.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(id) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.employee_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(employee_id) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(employee_id) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.document_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(document_type) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(document_type) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.title; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(title) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.document_status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(document_status) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(document_status) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.original_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(original_name) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(mime_type) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.issued_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(issued_at) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(issued_at) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.document_reference; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(document_reference) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.version; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(version) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(version) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(created_at) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_documents.content; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(content) ON TABLE public.employee_documents TO app_role;
GRANT SELECT(content) ON TABLE public.employee_documents TO ghhf_dashboard_reader;


--
-- Name: TABLE employee_field_locations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_field_locations TO ghhf_finance_owner;


--
-- Name: TABLE employee_incentive_records; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_incentive_records TO ghhf_finance_owner;


--
-- Name: COLUMN employee_incentive_records.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_records.employee_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(employee_id) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_records.incentive_rule_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(incentive_rule_id) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_records.calculated_amount; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(calculated_amount) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_records.approval_status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(approval_status) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_records.approval_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(approval_at) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_records.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.employee_incentive_records TO ghhf_dashboard_reader;


--
-- Name: TABLE employee_incentive_rules; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_incentive_rules TO ghhf_finance_owner;


--
-- Name: COLUMN employee_incentive_rules.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.employee_incentive_rules TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_incentive_rules.calculation_method; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(calculation_method) ON TABLE public.employee_incentive_rules TO ghhf_dashboard_reader;


--
-- Name: TABLE employee_leave_balances; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_leave_balances TO ghhf_finance_owner;


--
-- Name: TABLE employee_office_locations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_office_locations TO ghhf_finance_owner;


--
-- Name: TABLE employee_profiles; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_profiles TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_profiles TO app_role;


--
-- Name: TABLE employee_salary_components; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_salary_components TO ghhf_finance_owner;


--
-- Name: TABLE employee_salary_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_salary_history TO ghhf_finance_owner;


--
-- Name: TABLE employee_task_assignments; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_task_assignments TO ghhf_finance_owner;


--
-- Name: TABLE employee_task_updates; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_task_updates TO ghhf_finance_owner;


--
-- Name: COLUMN employee_task_updates.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_task_updates.task_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(task_id) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_task_updates.updated_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(updated_by) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_task_updates.progress_percentage; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(progress_percentage) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_task_updates.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(status) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_task_updates.review_remarks; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(review_remarks) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: COLUMN employee_task_updates.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.employee_task_updates TO ghhf_dashboard_reader;


--
-- Name: TABLE employee_work_report_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_work_report_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN employee_work_report_evidence.report_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(report_id) ON TABLE public.employee_work_report_evidence TO ghhf_dashboard_reader;


--
-- Name: TABLE employee_work_reports; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_work_reports TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.employee_work_reports TO app_role;


--
-- Name: TABLE employee_work_schedules; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.employee_work_schedules TO ghhf_finance_owner;


--
-- Name: TABLE fc_change; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_change TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.fc_change TO app_role;
GRANT SELECT ON TABLE public.fc_change TO app_role_poster;


--
-- Name: SEQUENCE fc_change_seq_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.fc_change_seq_seq TO app_role;


--
-- Name: TABLE fc_gate; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_gate TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.fc_gate TO app_role;
GRANT SELECT ON TABLE public.fc_gate TO app_role_poster;


--
-- Name: TABLE fc_identity; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_identity TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.fc_identity TO app_role;
GRANT SELECT ON TABLE public.fc_identity TO app_role_poster;


--
-- Name: COLUMN fc_identity.role_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(role_name) ON TABLE public.fc_identity TO app_role;


--
-- Name: TABLE fc_member; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_member TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.fc_member TO app_role;
GRANT SELECT ON TABLE public.fc_member TO app_role_poster;


--
-- Name: COLUMN fc_member.member; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(member) ON TABLE public.fc_member TO app_role;


--
-- Name: TABLE fc_origin; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_origin TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.fc_origin TO app_role;
GRANT SELECT ON TABLE public.fc_origin TO app_role_poster;


--
-- Name: TABLE fc_outcome; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_outcome TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.fc_outcome TO app_role;
GRANT SELECT,INSERT ON TABLE public.fc_outcome TO app_role_poster;


--
-- Name: TABLE fc_parent; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_parent TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.fc_parent TO app_role;
GRANT SELECT ON TABLE public.fc_parent TO app_role_poster;


--
-- Name: TABLE fc_private_document; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.fc_private_document TO app_role;


--
-- Name: TABLE fc_registration; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.fc_registration TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.fc_registration TO app_role;
GRANT SELECT,INSERT ON TABLE public.fc_registration TO app_role_poster;


--
-- Name: TABLE fc_reversal; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.fc_reversal TO app_role;


--
-- Name: TABLE fc_withdraw_key; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.fc_withdraw_key TO app_role;


--
-- Name: TABLE feature_flags; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.feature_flags TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.feature_flags TO app_role;
GRANT SELECT ON TABLE public.feature_flags TO app_role_poster;


--
-- Name: COLUMN feature_flags.code; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(code) ON TABLE public.feature_flags TO app_role;


--
-- Name: TABLE financial_account_mappings; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.financial_account_mappings TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.financial_account_mappings TO app_role;


--
-- Name: COLUMN financial_account_mappings.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_account_mappings TO app_role;


--
-- Name: TABLE financial_accounts; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,REFERENCES ON TABLE public.financial_accounts TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.financial_accounts TO app_role;


--
-- Name: COLUMN financial_accounts.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_accounts TO app_role;


--
-- Name: TABLE financial_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.financial_evidence TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.financial_evidence TO app_role;


--
-- Name: COLUMN financial_evidence.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.financial_evidence TO ghhf_finance_owner;
GRANT UPDATE(id) ON TABLE public.financial_evidence TO app_role;


--
-- Name: COLUMN financial_evidence.collection_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(collection_id) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.donation_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(donation_id) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.original_name; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(original_name) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(mime_type) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.file_size; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(file_size) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.sha256; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(sha256) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: COLUMN financial_evidence.evidence_kind; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(evidence_kind) ON TABLE public.financial_evidence TO ghhf_finance_owner;


--
-- Name: TABLE financial_idempotency; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.financial_idempotency TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.financial_idempotency TO app_role;


--
-- Name: COLUMN financial_idempotency.response_status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(response_status) ON TABLE public.financial_idempotency TO ghhf_finance_owner;


--
-- Name: COLUMN financial_idempotency.response_body; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(response_body) ON TABLE public.financial_idempotency TO ghhf_finance_owner;


--
-- Name: TABLE financial_journal_lines; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT ALL ON TABLE public.financial_journal_lines TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.financial_journal_lines TO app_role;
GRANT SELECT ON TABLE public.financial_journal_lines TO app_role_poster;


--
-- Name: COLUMN financial_journal_lines.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_journal_lines TO app_role;


--
-- Name: TABLE financial_journals; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT ALL ON TABLE public.financial_journals TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.financial_journals TO app_role;
GRANT SELECT ON TABLE public.financial_journals TO app_role_poster;


--
-- Name: COLUMN financial_journals.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.financial_journals TO ghhf_finance_owner;


--
-- Name: COLUMN financial_journals.posted_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(posted_at) ON TABLE public.financial_journals TO ghhf_finance_owner;


--
-- Name: TABLE financial_payment_methods; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.financial_payment_methods TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.financial_payment_methods TO app_role;


--
-- Name: COLUMN financial_payment_methods.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_payment_methods TO app_role;


--
-- Name: TABLE financial_receipts; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.financial_receipts TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.financial_receipts TO app_role;
GRANT SELECT ON TABLE public.financial_receipts TO app_role_poster;


--
-- Name: COLUMN financial_receipts.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_receipts TO app_role;


--
-- Name: TABLE financial_reconciliation_items; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.financial_reconciliation_items TO ghhf_finance_owner;


--
-- Name: TABLE financial_reconciliations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.financial_reconciliations TO ghhf_finance_owner;


--
-- Name: TABLE financial_reference_registry; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,DELETE ON TABLE public.financial_reference_registry TO ghhf_finance_owner;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.financial_reference_registry TO app_role;


--
-- Name: TABLE financial_review_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT ON TABLE public.financial_review_history TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.financial_review_history TO app_role;


--
-- Name: TABLE financial_settings; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.financial_settings TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.financial_settings TO app_role;
GRANT SELECT ON TABLE public.financial_settings TO app_role_poster;


--
-- Name: COLUMN financial_settings.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(id) ON TABLE public.financial_settings TO app_role;


--
-- Name: COLUMN financial_settings.currency; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(currency) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: COLUMN financial_settings.collection_limit; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(collection_limit) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: COLUMN financial_settings.donation_limit; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(donation_limit) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: COLUMN financial_settings.updated_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_by) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: COLUMN financial_settings.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: COLUMN financial_settings.internal_finance_enabled; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(internal_finance_enabled) ON TABLE public.financial_settings TO ghhf_finance_owner;
GRANT UPDATE(live_finance_enabled) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: COLUMN financial_settings.receipt_prefix; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(receipt_prefix) ON TABLE public.financial_settings TO ghhf_finance_owner;


--
-- Name: TABLE financial_transactions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT ALL ON TABLE public.financial_transactions TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.financial_transactions TO app_role;
GRANT SELECT ON TABLE public.financial_transactions TO app_role_poster;


--
-- Name: TABLE financial_trial_balance; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.financial_trial_balance TO ghhf_finance_owner;


--
-- Name: TABLE his_benefit_claims; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.his_benefit_claims TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.his_benefit_claims TO app_role;
GRANT SELECT ON TABLE public.his_benefit_claims TO ghhf_notification_owner;


--
-- Name: TABLE identity_card_templates; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.identity_card_templates TO ghhf_finance_owner;
GRANT SELECT,UPDATE ON TABLE public.identity_card_templates TO app_role;


--
-- Name: TABLE identity_cards; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.identity_cards TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.identity_cards TO app_role;


--
-- Name: COLUMN identity_cards.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.identity_cards TO app_role;


--
-- Name: TABLE in_app_notifications; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT ON TABLE public.in_app_notifications TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.in_app_notifications TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.in_app_notifications TO app_role;
GRANT SELECT ON TABLE public.in_app_notifications TO ghhf_notification_owner;


--
-- Name: TABLE incentive_calculation_previews; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.incentive_calculation_previews TO ghhf_finance_owner;


--
-- Name: TABLE incentive_calculation_queue; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.incentive_calculation_queue TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.incentive_calculation_queue TO app_role;
GRANT SELECT ON TABLE public.incentive_calculation_queue TO app_role_poster;


--
-- Name: COLUMN incentive_calculation_queue.calculated_amount; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(calculated_amount) ON TABLE public.incentive_calculation_queue TO app_role_poster;


--
-- Name: COLUMN incentive_calculation_queue.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.incentive_calculation_queue TO app_role_poster;


--
-- Name: COLUMN incentive_calculation_queue.error_message; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(error_message) ON TABLE public.incentive_calculation_queue TO app_role_poster;


--
-- Name: COLUMN incentive_calculation_queue.processed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(processed_at) ON TABLE public.incentive_calculation_queue TO app_role_poster;


--
-- Name: TABLE incentive_rule_versions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.incentive_rule_versions TO ghhf_finance_owner;


--
-- Name: TABLE internal_broadcast_control; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.internal_broadcast_control TO ghhf_broadcast_owner;
GRANT SELECT ON TABLE public.internal_broadcast_control TO ghhf_finance_owner;


--
-- Name: COLUMN internal_broadcast_control.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.internal_broadcast_control TO ghhf_dashboard_reader;


--
-- Name: COLUMN internal_broadcast_control.enabled; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(enabled) ON TABLE public.internal_broadcast_control TO ghhf_dashboard_reader;


--
-- Name: TABLE local_release_migrations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.local_release_migrations TO ghhf_finance_owner;


--
-- Name: TABLE member_kyc_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.member_kyc_documents TO ghhf_finance_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.member_kyc_documents TO app_role;
GRANT SELECT ON TABLE public.member_kyc_documents TO app_role_poster;
GRANT SELECT ON TABLE public.member_kyc_documents TO ghhf_notification_owner;


--
-- Name: COLUMN member_kyc_documents.user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(user_id) ON TABLE public.member_kyc_documents TO ghhf_finance_owner;


--
-- Name: COLUMN member_kyc_documents.document_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(document_type) ON TABLE public.member_kyc_documents TO ghhf_finance_owner;


--
-- Name: COLUMN member_kyc_documents.mime_type; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(mime_type) ON TABLE public.member_kyc_documents TO ghhf_finance_owner;


--
-- Name: COLUMN member_kyc_documents.file_data; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(file_data) ON TABLE public.member_kyc_documents TO ghhf_finance_owner;


--
-- Name: COLUMN member_kyc_documents.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(status) ON TABLE public.member_kyc_documents TO ghhf_finance_owner;


--
-- Name: TABLE notification_consents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.notification_consents TO ghhf_finance_owner;


--
-- Name: TABLE payment_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.payment_evidence TO ghhf_finance_owner;


--
-- Name: TABLE permissions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.permissions TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.permissions TO app_role;


--
-- Name: COLUMN permissions.code; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(code) ON TABLE public.permissions TO ghhf_finance_owner;


--
-- Name: TABLE qa_fixture_provenance; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.qa_fixture_provenance TO ghhf_finance_owner;


--
-- Name: TABLE registration_application_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.registration_application_documents TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.registration_application_documents TO app_role;


--
-- Name: TABLE registration_application_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.registration_application_history TO ghhf_finance_owner;


--
-- Name: TABLE registration_applications; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.registration_applications TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.registration_applications TO app_role;


--
-- Name: COLUMN registration_applications.status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(status) ON TABLE public.registration_applications TO app_role;


--
-- Name: COLUMN registration_applications.reviewed_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(reviewed_by) ON TABLE public.registration_applications TO app_role;


--
-- Name: COLUMN registration_applications.reviewed_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(reviewed_at) ON TABLE public.registration_applications TO app_role;


--
-- Name: COLUMN registration_applications.updated_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT UPDATE(updated_at) ON TABLE public.registration_applications TO app_role;


--
-- Name: TABLE roles; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.roles TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.roles TO app_role;


--
-- Name: TABLE sessions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.sessions TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.sessions TO app_role;


--
-- Name: COLUMN sessions.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.sessions TO ghhf_auth_owner;


--
-- Name: COLUMN sessions.user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(user_id),INSERT(user_id) ON TABLE public.sessions TO ghhf_auth_owner;


--
-- Name: COLUMN sessions.expires_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(expires_at),INSERT(expires_at) ON TABLE public.sessions TO ghhf_auth_owner;


--
-- Name: COLUMN sessions.revoked_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(revoked_at),UPDATE(revoked_at) ON TABLE public.sessions TO ghhf_auth_owner;
GRANT UPDATE(revoked_at) ON TABLE public.sessions TO app_role;


--
-- Name: TABLE user_permissions; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT,INSERT,DELETE ON TABLE public.user_permissions TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.user_permissions TO app_role;


--
-- Name: COLUMN user_permissions.user_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(user_id) ON TABLE public.user_permissions TO app_role;
GRANT SELECT(user_id) ON TABLE public.user_permissions TO ghhf_workspace_owner;
GRANT SELECT(user_id) ON TABLE public.user_permissions TO ghhf_notification_owner;
GRANT SELECT(user_id) ON TABLE public.user_permissions TO ghhf_dashboard_reader;


--
-- Name: COLUMN user_permissions.permission_code; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(permission_code) ON TABLE public.user_permissions TO app_role;
GRANT SELECT(permission_code) ON TABLE public.user_permissions TO ghhf_workspace_owner;
GRANT SELECT(permission_code) ON TABLE public.user_permissions TO ghhf_notification_owner;
GRANT SELECT(permission_code) ON TABLE public.user_permissions TO ghhf_dashboard_reader;


--
-- Name: COLUMN user_permissions.granted_by; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(granted_by) ON TABLE public.user_permissions TO app_role;


--
-- Name: TABLE withdrawal_audit_log; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.withdrawal_audit_log TO app_role;


--
-- Name: COLUMN withdrawal_audit_log.withdrawal_request_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(withdrawal_request_id) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_audit_log.actor_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(actor_id) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_audit_log.action; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(action) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_audit_log.from_status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(from_status) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_audit_log.to_status; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(to_status) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_audit_log.reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(reason) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: COLUMN withdrawal_audit_log.metadata; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(metadata) ON TABLE public.withdrawal_audit_log TO ghhf_finance_owner;


--
-- Name: TABLE withdrawal_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.withdrawal_documents TO ghhf_finance_owner;
GRANT SELECT,INSERT ON TABLE public.withdrawal_documents TO app_role;


--
-- Name: TABLE workspace_history; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.workspace_history TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.workspace_history TO app_role;
GRANT SELECT ON TABLE public.workspace_history TO ghhf_workspace_owner;
GRANT SELECT ON TABLE public.workspace_history TO ghhf_notification_owner;


--
-- Name: COLUMN workspace_history.record_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(record_id) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(record_id) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_history.module_key; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(module_key) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(module_key) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_history.actor_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(actor_id) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(actor_id) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_history.action; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(action) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(action) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_history.old_value; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(old_value) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(old_value) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_history.new_value; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(new_value) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(new_value) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: COLUMN workspace_history.reason; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT INSERT(reason) ON TABLE public.workspace_history TO ghhf_cms_draft119_writer;
GRANT INSERT(reason) ON TABLE public.workspace_history TO ghhf_cms_lifecycle_writer;


--
-- Name: SEQUENCE workspace_history_id_seq; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT USAGE ON SEQUENCE public.workspace_history_id_seq TO ghhf_cms_draft119_writer;
GRANT USAGE ON SEQUENCE public.workspace_history_id_seq TO ghhf_cms_lifecycle_writer;


--
-- Name: TABLE workspace_private_evidence; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.workspace_private_evidence TO ghhf_finance_owner;


--
-- Name: TABLE yojana_allocations; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_allocations TO ghhf_finance_owner;


--
-- Name: COLUMN yojana_allocations.id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(id) ON TABLE public.yojana_allocations TO ghhf_dashboard_reader;


--
-- Name: COLUMN yojana_allocations.campaign_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(campaign_id) ON TABLE public.yojana_allocations TO ghhf_dashboard_reader;


--
-- Name: COLUMN yojana_allocations.financial_transaction_id; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(financial_transaction_id) ON TABLE public.yojana_allocations TO ghhf_dashboard_reader;


--
-- Name: COLUMN yojana_allocations.amount; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(amount) ON TABLE public.yojana_allocations TO ghhf_dashboard_reader;


--
-- Name: COLUMN yojana_allocations.created_at; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT(created_at) ON TABLE public.yojana_allocations TO ghhf_dashboard_reader;


--
-- Name: TABLE yojana_application_documents; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_application_documents TO ghhf_finance_owner;


--
-- Name: TABLE yojana_applications; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_applications TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.yojana_applications TO app_role;


--
-- Name: TABLE yojana_beneficiaries; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_beneficiaries TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.yojana_beneficiaries TO app_role;


--
-- Name: TABLE yojana_disbursements; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_disbursements TO ghhf_finance_owner;


--
-- Name: TABLE yojana_membership_activation; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_membership_activation TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.yojana_membership_activation TO app_role;


--
-- Name: TABLE yojana_schemes; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_schemes TO ghhf_finance_owner;
GRANT SELECT ON TABLE public.yojana_schemes TO app_role;


--
-- Name: TABLE yojana_verified_people; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_verified_people TO ghhf_finance_owner;


--
-- Name: TABLE yojana_verified_relationships; Type: ACL; Schema: public; Owner: ghhf_owner
--

GRANT SELECT ON TABLE public.yojana_verified_relationships TO ghhf_finance_owner;


--
-- PostgreSQL database dump complete
--


