BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
CREATE VIEW public.cms_published_media_v1 WITH (security_barrier=true) AS
WITH published AS (
 SELECT DISTINCT ON (payload->>'website_collection',payload->>'website_slug') payload
 FROM public.workspace_records
 WHERE module_key='cms' AND status='PUBLISHED'
 AND payload->>'website_visibility'='PUBLIC_WEBSITE'
 AND payload->>'website_slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
 AND length(payload->>'website_slug')<=100
 AND jsonb_typeof(payload->'summary')='string'
 AND length(btrim(payload->>'summary')) BETWEEN 1 AND 600
 AND jsonb_typeof(payload->'body')='string' AND length(payload->>'body')<=12000
 AND payload->>'website_collection' IN ('management','team','projects','impact','gallery','news','achievements','certifications','testimonials','transparency','beti-yojana','shaadi-yojana','campaigns','events','contact','announcements','hero','homepage','work','about','president','mission','objectives','solutions','company','social','navigation','footer','seo')
 ORDER BY payload->>'website_collection',payload->>'website_slug',updated_at DESC,id
)
SELECT m.id,m.module_key,m.archived_at,m.visibility,m.mime_type,m.file_data
FROM public.workspace_media m
WHERE m.module_key='cms' AND m.archived_at IS NULL AND m.visibility<>'PRIVATE'
 AND EXISTS (SELECT 1 FROM published p WHERE
 (m.mime_type IN ('image/png','image/jpeg','image/webp') AND
 (m.id::text=p.payload->>'website_public_image_id' OR
 (p.payload->>'website_collection'='hero' AND m.id::text=p.payload->>'website_mobile_image_id')))
 OR (m.mime_type='application/pdf' AND p.payload->>'website_collection'='certifications'
 AND m.id::text=p.payload->>'website_public_pdf_id'));
REVOKE ALL ON public.cms_published_media_v1 FROM PUBLIC;
GRANT SELECT ON public.cms_published_media_v1 TO app_role;
COMMIT;
