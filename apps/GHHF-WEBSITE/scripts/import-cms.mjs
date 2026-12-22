import assert from 'node:assert/strict';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const [, , manifestName, mode, target='qa']=process.argv;
assert.ok(manifestName&&['--dry-run','--import-drafts'].includes(mode)&&['qa','primary'].includes(target),
 'Usage: node apps/GHHF-WEBSITE/scripts/import-cms.mjs <manifest.json> --dry-run|--import-drafts qa|primary');
const manifestPath=await realpath(manifestName),root=path.dirname(manifestPath);
const records=JSON.parse((await readFile(manifestPath,'utf8')).replace(/^\uFEFF/,''));
assert.ok(Array.isArray(records)&&records.length>=1&&records.length<=100,'Use a manifest with 1–100 records');
const collections=new Set(['about','president','mission','objectives','work','solutions','projects','management','team','achievements','certifications','gallery','testimonials','news','events','campaigns','company','contact','social','hero','homepage','impact','transparency','announcements','navigation','footer','seo','beti-yojana','shaadi-yojana']);
const allowedTypes={'jpg':'image/jpeg','jpeg':'image/jpeg',png:'image/png',webp:'image/webp'};
const keys=new Set();
const entries=[];
for(const [index,record] of records.entries()){
 const {title,collection,slug,summary,body,photo,alt,titleHi,summaryHi}=record;
 const error='Invalid content in manifest row '+(index+1);
 assert.ok(collections.has(collection)&&typeof slug==='string'&&slug.length<=100&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug),error);
 assert.ok(typeof title==='string'&&title.trim()&&title.length<=180,error);
 assert.ok(typeof summary==='string'&&summary.trim()&&summary.length<=600,error);
 assert.ok(typeof body==='string'&&body.length<=12000,error);
 for(const value of [alt,titleHi,summaryHi])assert.ok(value===undefined||typeof value==='string'&&value.length<=180,error);
 const key=collection+'/'+slug;
 assert.ok(!keys.has(key),'Duplicate collection and slug in manifest');keys.add(key);
 let image;
 if(photo){
  assert.equal(typeof photo,'string',error);
  assert.ok(!path.isAbsolute(photo),error);
  const source=await realpath(path.resolve(root,photo)),relative=path.relative(root,source);
  assert.ok(relative&&!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative),error);
  const info=await stat(source),type=allowedTypes[path.extname(source).slice(1).toLowerCase()];
  assert.ok(type&&info.isFile()&&info.size>0&&info.size<=5*1024*1024&&typeof alt==='string'&&alt.trim(),error);
  image={source,type,name:path.basename(source)};
 }
 entries.push({title,collection,slug,summary,body,image,alt,titleHi,summaryHi});
}
console.log('Validated',entries.length,'rows for draft import into',target);
if(mode==='--import-drafts'){
 const token=process.env.GHHF_CMS_IMPORT_TOKEN;
 assert.ok(token,'Set a current authorized ADMIN session token in GHHF_CMS_IMPORT_TOKEN');
 const origin=target==='primary'?'http://127.0.0.1:4001':'http://127.0.0.1:4002';
 const health=await fetch(origin+'/api/health',{redirect:'error'}).then(response=>response.json());
 assert.equal(health.database,target==='primary'?'ghhf_v2':'ghhf_master26_r1_qa');
 const base=origin+'/api/workspaces/cms';
 const options={redirect:'error',headers:{Authorization:'Bearer '+token}};
 async function request(url,method,extra={},body){
  const response=await fetch(url,{...options,method,headers:{...options.headers,...extra},body,signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error(method+' request failed with HTTP '+response.status);
  return response.json();
 }
 const media=new Map((await request(base+'/media','GET')).rows.map(item=>[item.sha256,item.id]));
 for(const [index,entry] of entries.entries()){
  const listing=await request(base+'?pageSize=100&q='+encodeURIComponent(entry.slug),'GET');
  if(listing.rows.some(item=>item.payload?.website_collection===entry.collection&&item.payload?.website_slug===entry.slug)){
   console.log('Skipped existing collection and slug in row',index+1);continue;
  }
  let imageId;
  if(entry.image){
   const bytes=await readFile(entry.image.source),hash=createHash('sha256').update(bytes).digest('hex');
   imageId=media.get(hash);
   if(!imageId){
    const uploaded=await request(base+'/media','POST',{'Content-Type':entry.image.type,'X-File-Name':encodeURIComponent(entry.image.name)},bytes);
    imageId=uploaded.id;media.set(hash,imageId);
   }
  }
  const payload={content_type:'PAGE',website_visibility:'PUBLIC_WEBSITE',website_collection:entry.collection,
   website_slug:entry.slug,summary:entry.summary,body:entry.body,website_public_image_id:imageId,
   website_image_alt:entry.alt,website_title_hi:entry.titleHi,website_summary_hi:entry.summaryHi};
  const result=await request(base,'POST',{'Content-Type':'application/json'},JSON.stringify({title:entry.title,payload}));
  assert.equal((result.row??result).status,'DRAFT','Import must produce a draft');
  console.log('Created draft for manifest row',index+1);
 }
}
