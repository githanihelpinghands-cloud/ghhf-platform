import express from 'express';
import rateLimit from 'express-rate-limit';
import {db} from './db.js';

export const websiteCollections=new Set([
 'management','team','projects','impact','gallery','news','achievements','certifications','testimonials',
 'transparency','beti-yojana','shaadi-yojana','campaigns','events','contact','announcements','hero','homepage','work',
 'about','president','mission','objectives','solutions','company','social','navigation','footer','seo',
]);
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const linkPattern=/^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/;
 const publicText={imageAlt:'website_image_alt',location:'website_location',status:'website_status',date:'website_date',
  cta:'website_cta',href:'website_href',titleHi:'website_title_hi',summaryHi:'website_summary_hi',issuer:'website_issuer',heading:'website_heading',highlightedHeading:'website_highlighted_heading'};
function publicPresentation(payload,hasImage,hasDocument){
 const result={};
 for(const [key,field] of Object.entries(publicText)){
  const text=payload[field];
  if(typeof text==='string'&&text.trim()&&text.length<=180&&(key!=='href'||linkPattern.test(text)))result[key]=text;
 }
 if(payload.website_featured==='FEATURED')result.featured=true;
 if(payload.website_section_visibility==='HIDDEN')result.visible=false;
 if(payload.website_section_visibility==='VISIBLE')result.visible=true;
for(const [key,field,max] of [['order','display_order',1000],['metric','website_metric',1e9],['progress','website_progress',100]]){
  const raw=payload[field];
  if(typeof raw==='number'&&Number.isSafeInteger(raw)&&raw>=0&&raw<=max)result[key]=raw;
}
if(typeof payload.website_slide_duration==='number'&&Number.isSafeInteger(payload.website_slide_duration)&&payload.website_slide_duration>=1000&&payload.website_slide_duration<=60000)
  result.slide_duration=payload.website_slide_duration;
if(typeof payload.website_image_focal==='string'&&/^\d+%\s+\d+%$/.test(payload.website_image_focal))result.focal=payload.website_image_focal;
if(typeof payload.website_overlay_darkness==='string'&&/^\d+%?$/.test(payload.website_overlay_darkness))result.overlay=payload.website_overlay_darkness.endsWith('%')?payload.website_overlay_darkness:payload.website_overlay_darkness+'%';
if(typeof payload.website_heading==='string'&&payload.website_heading.trim())result.website_heading=payload.website_heading;
if(typeof payload.website_highlighted_heading==='string'&&payload.website_highlighted_heading.trim())result.website_highlighted_heading=payload.website_highlighted_heading;
 if(hasImage)result.image=true;
 if(hasDocument)result.document=true;
 if(payload.website_gallery_autoscroll==='ON')result.autoScroll=true;
 if(Number.isSafeInteger(payload.website_gallery_scroll_ms)&&payload.website_gallery_scroll_ms>=3000&&payload.website_gallery_scroll_ms<=20000)
  result.scrollMs=payload.website_gallery_scroll_ms;
 return result;
}
export function validWebsitePublication(payload){
 return websiteCollections.has(payload.website_collection)&&
  typeof payload.website_slug==='string'&&payload.website_slug.length<=100&&slugPattern.test(payload.website_slug)&&
  typeof payload.summary==='string'&&payload.summary.trim().length>0&&payload.summary.length<=600&&
  (!payload.website_href||typeof payload.website_href==='string'&&linkPattern.test(payload.website_href))&&
  (!payload.website_mobile_image_id||(payload.website_collection==='hero'&&typeof payload.website_mobile_image_id==='string'&&uuidPattern.test(payload.website_mobile_image_id)))&&
  (!payload.website_public_image_id||typeof payload.website_public_image_id==='string'&&uuidPattern.test(payload.website_public_image_id))&&
  (!payload.website_public_pdf_id||(payload.website_collection==='certifications'&&typeof payload.website_public_pdf_id==='string'&&uuidPattern.test(payload.website_public_pdf_id)))&&
  typeof payload.body==='string'&&payload.body.length<=12000;
}
const publicCriteria=`module_key='cms' AND status='PUBLISHED'
 AND payload->>'website_visibility'='PUBLIC_WEBSITE'
 AND payload->>'website_slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
 AND length(payload->>'website_slug')<=100
 AND jsonb_typeof(payload->'summary')='string'
 AND length(btrim(payload->>'summary')) BETWEEN 1 AND 600
 AND jsonb_typeof(payload->'body')='string' AND length(payload->>'body')<=12000`;

const router=express.Router();
router.use(rateLimit({windowMs:60_000,limit:600,standardHeaders:'draft-7',legacyHeaders:false}));
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
async function readCollections(keys){
 const result=await db.query(`WITH ranked AS (
  SELECT *,row_number() OVER(PARTITION BY payload->>'website_collection',payload->>'website_slug'
    ORDER BY updated_at DESC,id) AS slug_rank
  FROM workspace_records WHERE ${publicCriteria} AND payload->>'website_collection'=ANY($1)
 ), ordered AS (
  SELECT *,row_number() OVER(PARTITION BY payload->>'website_collection'
   ORDER BY CASE WHEN payload->>'display_order' ~ '^[0-9]{1,4}$'
    THEN least((payload->>'display_order')::int,1001) ELSE 1001 END,payload->>'website_slug') AS position
  FROM ranked WHERE slug_rank=1
 )
 SELECT payload->>'website_collection' AS collection,payload->>'website_slug' AS slug,left(title,180) AS title,
  payload->>'summary' AS summary,payload->>'body' AS body,payload,
  EXISTS(SELECT 1 FROM public.cms_published_media_v1 m WHERE m.id::text=payload->>'website_public_image_id'
    AND m.module_key='cms' AND m.archived_at IS NULL AND m.visibility<>'PRIVATE' AND m.mime_type IN ('image/png','image/jpeg','image/webp')) AS has_image,
  EXISTS(SELECT 1 FROM public.cms_published_media_v1 m WHERE m.id::text=payload->>'website_mobile_image_id'
    AND m.module_key='cms' AND m.archived_at IS NULL AND m.visibility<>'PRIVATE' AND m.mime_type IN ('image/png','image/jpeg','image/webp')) AS has_mobile,
  (payload->>'website_collection'='certifications' AND EXISTS(SELECT 1 FROM public.cms_published_media_v1 d WHERE d.id::text=payload->>'website_public_pdf_id' AND d.module_key='cms' AND d.archived_at IS NULL AND d.visibility<>'PRIVATE' AND d.mime_type='application/pdf')) AS has_document
 FROM ordered WHERE position<=100 ORDER BY collection,position`,[keys]);
 const grouped=Object.fromEntries(keys.map(key=>[key,[]]));
 for(const {collection,slug,title,summary,body,payload,has_image,has_document,has_mobile} of result.rows){
  grouped[collection].push({...(collection==="hero"&&has_mobile?{mobile:true}:{}),slug,title,summary,body,...publicPresentation(payload,has_image,has_document)});
 }
 return grouped;
}
router.get('/homepage-content',async(_req,res,next)=>{
 try{
  const groups=await readCollections([...websiteCollections]);
  return res.json({groups:Object.fromEntries(Object.entries(groups).map(([key,items])=>{
   if(key==='hero')return [key,items.filter(item=>item.image&&item.visible!==false)];
   if(key==='homepage')return [key,items];
   if(key==='gallery'||key==='certifications'){
    const media=items.filter(item=>item.image||(key==='certifications'&&item.document));
    return [key,media.filter(item=>item.visible===true||(item.visible===undefined&&item.featured)).slice(0,8)];
   }
   const featured=items.filter(item=>item.featured);
   return [key,(featured.length?featured:items).slice(0,4)];
  }))});
 }catch(error){return next(error);}
});
router.get('/:collection',async(req,res,next)=>{
 const {collection}=req.params;
 if(!websiteCollections.has(collection))return res.status(404).json({message:'Collection not found'});
 try{return res.json({items:(await readCollections([collection]))[collection]});}
 catch(error){return next(error);}
});
router.get('/:collection/:slug/image',async(req,res,next)=>{
 const {collection,slug}=req.params;
 if(!websiteCollections.has(collection)||slug.length>100||!slugPattern.test(slug))return res.sendStatus(404);
 try{
  const result=await db.query(`SELECT m.mime_type,m.file_data FROM (
    SELECT payload FROM workspace_records
    WHERE ${publicCriteria} AND payload->>'website_collection'=$1 AND payload->>'website_slug'=$2
    ORDER BY updated_at DESC,id LIMIT 1
   ) r JOIN public.cms_published_media_v1 m ON m.id::text=r.payload->>($3::text)
   WHERE m.module_key='cms' AND m.archived_at IS NULL AND m.visibility<>'PRIVATE' AND m.mime_type IN ('image/png','image/jpeg','image/webp')`,[collection,slug,collection==='hero'&&req.query.mobile==='1'?'website_mobile_image_id':'website_public_image_id']);
  if(!result.rowCount)return res.sendStatus(404);
  const image=result.rows[0];
  return res.set({'Content-Type':image.mime_type,'X-Content-Type-Options':'nosniff'}).send(image.file_data);
 }catch(error){return next(error);}
});
router.get('/certifications/:slug/document',async(req,res,next)=>{
 const {slug}=req.params;
 if(slug.length>100||!slugPattern.test(slug))return res.sendStatus(404);
 try{
  const result=await db.query(`SELECT m.file_data FROM (
    SELECT payload FROM workspace_records
    WHERE ${publicCriteria} AND payload->>'website_collection'='certifications' AND payload->>'website_slug'=$1
    ORDER BY updated_at DESC,id LIMIT 1
   ) r JOIN public.cms_published_media_v1 m ON m.id::text=r.payload->>'website_public_pdf_id'
   WHERE m.module_key='cms' AND m.archived_at IS NULL AND m.visibility<>'PRIVATE' AND m.mime_type='application/pdf'`,[slug]);
  if(!result.rowCount)return res.sendStatus(404);
  return res.set({'Content-Type':'application/pdf','Content-Disposition':'inline; filename="certificate.pdf"',
   'X-Content-Type-Options':'nosniff'}).send(result.rows[0].file_data);
 }catch(error){return next(error);}
});
router.use((error,req,_res,next)=>{
 if (/^[0-9A-Z]{5}$/.test(error.code)) {
  console.error('Public CMS',req.route?.path,'SQLSTATE',error.code,
    error.code==='42501' ? error.message.match(/^permission denied for (table|view|schema) [a-z0-9_]+$/i)?.[0] ?? 'permission denied' : 'database error');
 }
 next(error);
});
export default router;
