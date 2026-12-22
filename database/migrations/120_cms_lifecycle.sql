BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='20s';
DO $guard$
DECLARE sys text := (SELECT system_identifier::text FROM pg_control_system());
BEGIN
 IF NOT ((current_database()='ghhf_v2' AND sys='7714321797809405991') OR
 (current_database() ~ '^review_[0-9]+$' AND sys<>'7714321797809405991'
 AND current_setting('ghhf.qa_cluster',true) IS NOT DISTINCT FROM sys))
 THEN RAISE EXCEPTION 'Unexpected target'; END IF;
END $guard$;
CREATE ROLE ghhf_cms_lifecycle_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public,ghhf_auth,ghhf_workspace TO ghhf_cms_lifecycle_writer;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid) TO ghhf_cms_lifecycle_writer;
GRANT SELECT,UPDATE(status,updated_by,updated_at,submitted_at,approved_at) ON public.workspace_records TO ghhf_cms_lifecycle_writer;
GRANT SELECT(id,module_key,mime_type,archived_at,visibility,title,description,alt_text,category),
 UPDATE(title,description,alt_text,category,visibility,archived_at) ON public.workspace_media TO ghhf_cms_lifecycle_writer;
GRANT INSERT(record_id,module_key,actor_id,action,old_value,new_value,reason) ON public.workspace_history TO ghhf_cms_lifecycle_writer;
GRANT INSERT(actor_id,action,entity_type,entity_id,metadata) ON public.audit_logs TO ghhf_cms_lifecycle_writer;
GRANT USAGE ON SEQUENCE public.workspace_history_id_seq,public.audit_logs_id_seq TO ghhf_cms_lifecycle_writer;

CREATE FUNCTION ghhf_workspace.cms_transition(actor uuid,sid uuid,target uuid,expected timestamptz,op text,note text)
RETURNS public.workspace_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $body$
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
END $body$;

CREATE FUNCTION ghhf_workspace.cms_media_change(actor uuid,sid uuid,target uuid,heading text,descr text,alt text,cat text,vis text,retire boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $body$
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
END $body$;
ALTER FUNCTION ghhf_workspace.cms_transition(uuid,uuid,uuid,timestamptz,text,text) OWNER TO ghhf_cms_lifecycle_writer;
REVOKE ALL ON FUNCTION ghhf_workspace.cms_transition(uuid,uuid,uuid,timestamptz,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.cms_transition(uuid,uuid,uuid,timestamptz,text,text) TO app_role;
ALTER FUNCTION ghhf_workspace.cms_media_change(uuid,uuid,uuid,text,text,text,text,text,boolean) OWNER TO ghhf_cms_lifecycle_writer;
REVOKE ALL ON FUNCTION ghhf_workspace.cms_media_change(uuid,uuid,uuid,text,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.cms_media_change(uuid,uuid,uuid,text,text,text,text,text,boolean) TO app_role;
COMMIT;
