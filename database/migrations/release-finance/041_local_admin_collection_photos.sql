DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified local migration target required';
  END IF;
END
$guard$;

ALTER TABLE public.member_profiles ADD COLUMN registered_via_agent_id uuid REFERENCES public.agent_profiles(user_id);
CREATE INDEX member_profiles_registered_via_agent_idx ON public.member_profiles(registered_via_agent_id);
ALTER TABLE public.financial_collections ADD COLUMN donor_name varchar(150);

CREATE FUNCTION public.is_collection_image(mime text, content bytea)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $f$
  SELECT octet_length(content) BETWEEN 32 AND 5242880 AND CASE mime
    WHEN 'image/png' THEN substring(content FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex')
    WHEN 'image/jpeg' THEN substring(content FROM 1 FOR 3)=decode('ffd8ff','hex')
      AND substring(content FROM octet_length(content)-1)=decode('ffd9','hex')
    ELSE false END
$f$;

CREATE TABLE public.collection_payer_photos (
  collection_id uuid PRIMARY KEY REFERENCES public.financial_collections(id),
  payer_id uuid REFERENCES public.users(id),
  source_kyc_id uuid REFERENCES public.member_kyc_documents(id),
  mime_type text NOT NULL,
  file_data bytea NOT NULL CHECK (public.is_collection_image(mime_type,file_data)),
  sha256 text NOT NULL CHECK (sha256=encode(public.digest(file_data,'sha256'),'hex')),
  verified_by uuid NOT NULL REFERENCES public.users(id),
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
REVOKE ALL ON public.collection_payer_photos FROM PUBLIC;

CREATE FUNCTION public.protect_collection_payer_photo()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $f$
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
$f$;
CREATE TRIGGER protect_collection_payer_photo BEFORE INSERT OR UPDATE OR DELETE ON public.collection_payer_photos
FOR EACH ROW EXECUTE FUNCTION public.protect_collection_payer_photo();

CREATE FUNCTION public.require_collection_payer_photo()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $f$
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
$f$;
CREATE TRIGGER require_collection_payer_photo BEFORE INSERT OR UPDATE OF status
ON public.financial_collections FOR EACH ROW EXECUTE FUNCTION public.require_collection_payer_photo();
