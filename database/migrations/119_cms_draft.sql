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
CREATE ROLE ghhf_cms_draft119_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public,ghhf_auth,ghhf_workspace TO ghhf_cms_draft119_writer;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid) TO ghhf_cms_draft119_writer;
GRANT SELECT, INSERT(module_key,title,payload,status,owner,created_by,updated_by,due_date,starts_at,ends_at),
 UPDATE(title,payload,updated_by,updated_at,due_date,starts_at,ends_at)
 ON public.workspace_records TO ghhf_cms_draft119_writer;
-- PostgreSQL requires UPDATE on at least one column for FOR SHARE. No media DML in the gateway.
GRANT SELECT(id,module_key,mime_type,archived_at,visibility), UPDATE(title)
 ON public.workspace_media TO ghhf_cms_draft119_writer;
GRANT INSERT(record_id,module_key,actor_id,action,old_value,new_value,reason)
 ON public.workspace_history TO ghhf_cms_draft119_writer;
GRANT USAGE ON SEQUENCE public.workspace_history_id_seq TO ghhf_cms_draft119_writer;
CREATE FUNCTION ghhf_workspace.save_cms_draft(actor uuid,sid uuid,target uuid,expected timestamptz,
 heading text,doc jsonb,due date,starts timestamptz,ends timestamptz)
RETURNS public.workspace_records LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $body$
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
END $body$;
ALTER FUNCTION ghhf_workspace.save_cms_draft(uuid,uuid,uuid,timestamptz,text,jsonb,date,timestamptz,timestamptz) OWNER TO ghhf_cms_draft119_writer;
REVOKE ALL ON FUNCTION ghhf_workspace.save_cms_draft(uuid,uuid,uuid,timestamptz,text,jsonb,date,timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.save_cms_draft(uuid,uuid,uuid,timestamptz,text,jsonb,date,timestamptz,timestamptz) TO app_role;
CREATE ROLE ghhf_cms_media_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA public,ghhf_auth,ghhf_workspace TO ghhf_cms_media_writer;
GRANT EXECUTE ON FUNCTION ghhf_auth.session_actor(uuid,uuid) TO ghhf_cms_media_writer;
GRANT SELECT(id,module_key,original_name,mime_type,file_size,sha256,created_at,archived_at),
 INSERT(module_key,original_name,mime_type,file_data,file_size,sha256,uploaded_by)
 ON public.workspace_media TO ghhf_cms_media_writer;
GRANT INSERT(actor_id,action,entity_type,entity_id,metadata) ON public.audit_logs TO ghhf_cms_media_writer;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO ghhf_cms_media_writer;
CREATE FUNCTION ghhf_workspace.store_cms_media(actor uuid,sid uuid,fname text,mime text,bytes bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $media$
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
END $media$;
ALTER FUNCTION ghhf_workspace.store_cms_media(uuid,uuid,text,text,bytea) OWNER TO ghhf_cms_media_writer;
REVOKE ALL ON FUNCTION ghhf_workspace.store_cms_media(uuid,uuid,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ghhf_workspace.store_cms_media(uuid,uuid,text,text,bytea) TO app_role;
COMMIT;
