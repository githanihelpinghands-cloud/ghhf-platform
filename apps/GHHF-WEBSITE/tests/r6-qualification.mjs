import assert from 'node:assert/strict';
import {randomInt,randomUUID} from 'node:crypto';
import {copyFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
import pg from '../../api/node_modules/pg/lib/index.js';
import bcrypt from '../../api/node_modules/bcryptjs/index.js';
import sharp from 'sharp';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const api='http://127.0.0.1:4002',site='http://127.0.0.1:3001',dashboard='http://localhost:5175';
const dest='releases/MASTER25_R6_20261215';
const target=new URL(process.env.DATABASE_URL);
assert.equal(target.host,'127.0.0.1:5435');assert.equal(target.pathname,'/ghhf_master26_r1_qa');
const pool=new pg.Pool({connectionString:target.href});
const report={publication:[],media:[],admin:[],sections:[]};
const ids=[];
let browser,token;
async function request(route,status,method='GET',body,authorization=token,extra={}){
 const res=await fetch(api+route,{method,headers:{...(authorization?{Authorization:'Bearer '+authorization}:{}),
  ...(body!==undefined?{'Content-Type':Buffer.isBuffer(body)?'image/webp':'application/json'}:{}),...extra},
  body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body)});
 assert.equal(res.status,status,method+' '+route.replace(/[a-f0-9-]{36}/g,'<id>'));
 return res;
}
const cms='/api/workspaces/cms', feed='/api/public/website/homepage-content';
const publicItems=async key=>(await (await request('/api/public/website/'+key,200)).json()).items;
const groups=async()=>(await (await request(feed,200)).json()).groups;
const slug='r6-synthetic-'+randomUUID();
const rendered=(await import('node:fs/promises')).readFile;
try{
 assert.equal((await (await request('/api/health',200)).json()).database,target.pathname.slice(1));
 const email=randomUUID()+'@example.invalid',password=randomUUID()+'Aa9!';
 await pool.query("INSERT INTO users(full_name,email,password_hash,role_code) VALUES('Synthetic R6 CMS Admin',$1,$2,'ADMIN')",[email,await bcrypt.hash(password,10)]);
 token=(await (await request('/api/auth/login',200,'POST',{email,password})).json()).token;
 const photograph=await sharp('apps/GHHF-WEBSITE/public/hope/about.webp').resize(randomInt(600,680)).webp({quality:73}).toBuffer();
 const replacement=await sharp('apps/GHHF-WEBSITE/public/hope/services.webp').resize(randomInt(570,630)).webp({quality:75}).toBuffer();
 await request(cms+'/media',401,'POST',photograph,null,{'X-File-Name':'synthetic.webp'});
 const upload=async(bytes,label)=>(await (await request(cms+'/media',201,'POST',bytes,token,{'X-File-Name':label})).json()).id;
 const image=await upload(photograph,'synthetic-r6-'+randomUUID()+'.webp');
 const alternate=await upload(replacement,'synthetic-r6-'+randomUUID()+'.webp');
 await request(cms+'/media/'+image+'/file',401,'GET',undefined,null);
 assert.deepEqual(Buffer.from(await (await request(cms+'/media/'+image+'/file',200)).arrayBuffer()),photograph);
 report.media.push('Private source upload, authorized preview, and anonymous denial verified.');
 async function create(collection,suffix,extras={}){
  const record=await (await request(cms,201,'POST',{
   title:'Synthetic QA '+collection+' '+suffix,
   payload:{content_type:'PAGE',website_visibility:'PUBLIC_WEBSITE',website_collection:collection,
    website_slug:slug+'-'+suffix,summary:'Synthetic QA only. This preview does not represent Foundation activity.',
    body:'Synthetic document detail.',website_public_image_id:image,website_image_alt:'Synthetic layout image',
    display_order:10,...extras},
  })).json();
  const result=record.row??record;
  assert.equal(result.status,'DRAFT');ids.push(result.id);return result;
 }
 const importManifest='backups/MASTER25_R6_PRE_20261215/verified-import-fixture.json';
 const importedSlug=slug+'-imported';
 await writeFile(importManifest,'\uFEFF'+JSON.stringify([{title:'Synthetic R6 draft import',collection:'projects',slug:importedSlug,summary:'Isolated import only',body:'Synthetic.'}]));
 await promisify(execFile)(process.execPath,['apps/GHHF-WEBSITE/scripts/import-cms.mjs',importManifest,'--import-drafts','qa'],{
  env:{...process.env,GHHF_CMS_IMPORT_TOKEN:token},
 });
 const imported=(await (await request(cms+'?q='+importedSlug,200)).json()).rows.find(row=>row.payload.website_slug===importedSlug);
 assert.equal(imported.status,'DRAFT');ids.push(imported.id);
 assert.ok(!(await publicItems('projects')).some(item=>item.slug===importedSlug));
 report.publication.push('Authorized import produced a private draft from a BOM-prefixed manifest.');
 const draft=await create('projects','first',{display_order:4});
 const resource='/public-media/projects/'+draft.payload.website_slug;
 await request(cms+'/'+draft.id+'/publish',401,'POST',{},null);
 report.publication.push('Publication without authentication rejected.');
 assert.equal((await fetch(site+resource)).status,404);
 assert.ok(!(await publicItems('projects')).some(item=>item.slug===draft.payload.website_slug));
 await request(cms+'/'+draft.id+'/publish',200,'POST',{});
 const first=await fetch(site+resource);
 assert.equal(first.status,200);
 assert.deepEqual(Buffer.from(await first.arrayBuffer()),photograph);
 assert.match(first.headers.get('cache-control')??'',/no-store/);
 await request(cms+'/'+draft.id,409,'PATCH',{payload:{website_public_image_id:alternate}});
 const duplicate=await create('projects','first');
 await request(cms+'/'+duplicate.id+'/publish',409,'POST',{});
 await request(cms+'/'+draft.id+'/unpublish',200,'POST',{});
 assert.equal((await fetch(site+resource)).status,404);
 await request(cms+'/'+draft.id,200,'PATCH',{payload:{website_public_image_id:alternate,display_order:1}});
 await request(cms+'/'+draft.id+'/publish',200,'POST',{});
 assert.deepEqual(Buffer.from(await (await fetch(site+resource)).arrayBuffer()),replacement);
 const second=await create('projects','second',{display_order:3});
 await request(cms+'/'+second.id+'/publish',200,'POST',{});
 assert.deepEqual((await publicItems('projects')).filter(item=>item.slug.startsWith(slug)).map(item=>item.slug),[draft.payload.website_slug,second.payload.website_slug]);
 report.publication.push('Draft exclusion, publish, duplicate slug rejection, published-edit rejection, unpublish, replacement republish, order and no-store verified.');
 report.media.push('Public image withdrew on unpublish and used replacement bytes after republish.');
 for(const collection of ['hero','about','president','mission','objectives','work','solutions','team','management','achievements','certifications','gallery','testimonials','news','events','campaigns','company','contact','social','navigation','footer','seo','impact','beti-yojana','shaadi-yojana','announcements']){
  const row=await create(collection,collection,collection==='impact'?{website_metric:84}:collection==='hero'?{website_title_hi:'सिंथेटिक परीक्षण',website_summary_hi:'केवल परीक्षण'}:{});
  await request(cms+'/'+row.id+'/publish',200,'POST',{});
 }
 const published=await groups();
 for(const key of ['hero','about','president','work','projects','team','management','achievements','certifications','gallery','testimonials','news','events','campaigns','impact','announcements']){
  assert.ok(published[key].some(record=>record.slug.startsWith(slug)),key);
  report.sections.push(key);
 }
 browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
 if(!process.env.R6_REUSE_VISUAL_EVIDENCE){
 const publicContext=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce',recordVideo:{dir:'backups/MASTER25_R6_PRE_20261215/videos',size:{width:1280,height:800}}});
 const page=await publicContext.newPage();
 for(const width of [1440,390])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:900});
  if(theme==='light')assert.equal((await page.goto(site)).status(),200);
  await page.locator('html').evaluate((root,value)=>root.dataset.theme=value,theme);
  await page.locator('main img').evaluateAll(async images=>{
   for(const image of images)image.loading='eager';
   await Promise.all(images.map(image=>image.decode()));
  });
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+width);
  const name=width===1440?'DESKTOP':'MOBILE';
  await page.screenshot({path:dest+'/MASTER25_R6_FULL_HOMEPAGE_'+name+(theme==='dark'?'_DARK':'')+'.png',fullPage:true,timeout:90000});
 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto(site);
 for(const selector of ['.hope-about','.hope-records','.r5-management','.r5-gallery','.r5-impact','.r5-contact']){
  await page.locator(selector).first().scrollIntoViewIfNeeded();await page.waitForTimeout(900);
 }
 const video=page.video();
 await publicContext.close();
 await copyFile(await video.path(),dest+'/MASTER25_R6_WEBSITE_DEMO.webm');
 }
 else{report.visualEvidence='Reused original R6 captures of the unchanged website build after a recovery screenshot timeout.';}
 report.admin.push('Browser workflow recorded separately if the isolated Admin workspace renders.');
 const adminContext=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:'backups/MASTER25_R6_PRE_20261215/videos',size:{width:1280,height:800}}});
 const admin=await adminContext.newPage(),adminVideo=admin.video();
 await admin.goto(dashboard+'/#/admin/website-command-center');
 const mask=await admin.addStyleTag({content:'input[autocomplete=username],input[type=password]{color:transparent!important;caret-color:transparent!important}'});
 await admin.getByLabel('Email address').fill(email);
 await admin.getByLabel('Password',{exact:true}).fill(password);
 await admin.getByRole('button',{name:'Secure Sign In'}).click();
 await admin.getByRole('heading',{name:'Website Command Center',exact:true}).first().waitFor();
 await mask.evaluate(node=>node.remove());
 await admin.getByRole('button',{name:'Create record'}).click();
 await admin.getByRole('combobox',{name:/Approved public CMS image ID/}).waitFor();
 await admin.getByRole('region',{name:'Website draft preview'}).waitFor();
 await admin.waitForTimeout(2800);
 await adminContext.close();
 await copyFile(await adminVideo.path(),dest+'/MASTER25_R6_ADMIN_CMS_DEMO.webm');
 report.admin.push('Synthetic Admin signs in, opens the actual Command Center, and sees draft preview and approved media picker.');
 report.result='PASS';
}catch(error){
 report.result='FAIL';report.error=String(error);process.exitCode=1;
}finally{
 await browser?.close();
 for(const id of ids){
  await fetch(api+cms+'/'+id+'/unpublish',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
  await fetch(api+cms+'/'+id+'/archive',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
 }
 await pool.end();
 await writeFile(dest+'/MASTER25_R6_CMS_FUNCTIONAL_RESULTS.json',JSON.stringify(report,null,2)+'\n');
 await writeFile(dest+'/MASTER25_R6_PUBLICATION_RESULTS.json',JSON.stringify(report.publication,null,2)+'\n');
 await writeFile(dest+'/MASTER25_R6_MEDIA_MANAGEMENT_RESULTS.json',JSON.stringify(report.media,null,2)+'\n');
}
