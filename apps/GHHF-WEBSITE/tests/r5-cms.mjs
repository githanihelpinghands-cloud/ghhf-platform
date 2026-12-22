import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
import pg from '../../api/node_modules/pg/lib/index.js';
import bcrypt from '../../api/node_modules/bcryptjs/index.js';
import sharp from 'sharp';

const base='http://127.0.0.1:4002', website='http://127.0.0.1:3001';
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:5435');
assert.equal(url.pathname,'/ghhf_master26_r1_qa');
const pool=new pg.Pool({connectionString:url.href});
const release='releases/MASTER25_R5_20261215';
const ids=[];
const observations=[];
let token,browser;
async function api(path,expected,method='GET',payload,authorization=token){
 const result=await fetch(base+path,{method,headers:{
  ...(payload!==undefined?{'Content-Type':'application/json'}:{}),...(authorization?{Authorization:'Bearer '+authorization}:{}),
 },body:payload===undefined?undefined:JSON.stringify(payload)});
 assert.equal(result.status,expected,method+' '+path.replace(/[a-f0-9-]{36}/g,'<id>'));
 return result.json();
}
try{
 assert.equal((await api('/api/health',200)).database,url.pathname.slice(1));
 const email=randomUUID()+'@example.invalid',password=randomUUID()+'R5!9';
 await pool.query("INSERT INTO users(full_name,email,password_hash,role_code) VALUES('Synthetic R5 preview Admin',$1,$2,'ADMIN')",[email,await bcrypt.hash(password,10)]);
 token=(await api('/api/auth/login',200,'POST',{email,password})).token;
 const [r,g,b]=randomBytes(3);
 const resize=await sharp({create:{width:673,height:491,channels:3,background:{r,g,b}}}).png().toBuffer();
 const upload=await fetch(base+'/api/workspaces/cms/media',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'image/png','X-File-Name':'synthetic-r5.png'},body:resize});
 assert.equal(upload.status,201);
 const media=await upload.json();
 const collections=['management','team','achievements','certifications','gallery','gallery','testimonials','news','news','impact'];
 let galleryId;
 for(const [index,collection] of collections.entries()){
  const slug='synthetic-r5-'+randomUUID();
  const record=await api('/api/workspaces/cms',201,'POST',{
   title:'Synthetic QA '+collection+' '+index,
   payload:{content_type:'PAGE',website_visibility:'PUBLIC_WEBSITE',website_collection:collection,
    website_slug:slug,summary:'Synthetic fixture for layout qualification. This is not a Foundation record.',body:'Synthetic QA detail.',
    website_public_image_id:media.id,website_image_alt:'Synthetic flat colour test image',
    website_date:'2026-12-15',...(collection==='impact'?{website_metric:125}:{}),
   }
  });
  const id=record.row?.id??record.id;
  assert.ok(id);ids.push(id);
  if(!galleryId&&collection==='gallery'){
   assert.equal((await fetch(website+'/public-media/gallery/'+slug)).status,404);
   galleryId=slug;
  }
  await api('/api/workspaces/cms/'+id+'/publish',200,'POST',{});
 }
 observations.push('Draft image inaccessible. Synthetic fixtures explicitly published only in 5435.');
 browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 assert.equal((await page.goto(website)).status(),200);
 for(const key of new Set(collections))assert.ok(await page.locator('[data-editorial='+key+']').isVisible(),key);
 await page.locator('.r5-gallery button').first().click();
 const dialog=page.getByRole('dialog');
 assert.ok(await dialog.isVisible());
 await page.keyboard.press('ArrowRight');
 assert.ok(await dialog.getByText('2 of 2').isVisible());
 await page.keyboard.press('Escape');
 assert.equal(await dialog.isVisible(),false);
 const news=page.locator('.r5-news a[href^="/news/"]').first();
 const href=await news.getAttribute('href');
 assert.ok(href);
 assert.equal((await page.request.get(website+href)).status(),200);
 await page.getByRole('heading',{name:'Our Impact',exact:true}).scrollIntoViewIfNeeded();
 assert.equal(await page.locator('.r5-impact strong').innerText(),'125');
 await page.screenshot({path:release+'/MASTER25_R5_ISOLATED_SYNTHETIC_QA.png',fullPage:true});
 observations.push('Portrait, awards, certificates, gallery, stories, news and impact rendered. Lightbox keyboard controls and news detail worked.');
}catch(error){
 observations.push(String(error));process.exitCode=1;
}finally{
 await browser?.close();
 for(const id of ids){
  await api('/api/workspaces/cms/'+id+'/unpublish',200,'POST',{}).catch(()=>{process.exitCode=1;});
  await api('/api/workspaces/cms/'+id+'/archive',200,'POST',{}).catch(()=>{process.exitCode=1;});
 }
 await pool.end();
 await writeFile(release+'/isolated-qa.json',JSON.stringify({result:process.exitCode?'FAIL':'PASS',observations},null,2)+'\n');
}
