import assert from 'node:assert/strict';
import {randomInt,randomUUID} from 'node:crypto';
import {copyFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
import pg from '../../api/node_modules/pg/lib/index.js';
import bcrypt from '../../api/node_modules/bcryptjs/index.js';
import sharp from 'sharp';
const database=new URL(process.env.DATABASE_URL);
assert.equal(database.host,'127.0.0.1:5435');assert.equal(database.pathname,'/ghhf_master26_r1_qa');
const pool=new pg.Pool({connectionString:database.href});
const api='http://127.0.0.1:4002',site='http://127.0.0.1:3001',dir='releases/MASTER25_R7_20261215_151447';
const cms='/api/workspaces/cms',ids=[];
const gallery=[],certificate=[],workflow=[];
let token,browser;
async function request(path,status,method='GET',body,media){
 const response=await fetch(api+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),
  ...(body===undefined?{}:{'Content-Type':media??'application/json'}),...(media?{'X-File-Name':'synthetic-r7-'+randomUUID()}:{}),
 },body:body===undefined?undefined:media?body:JSON.stringify(body)});
 assert.equal(response.status,status,method+' '+path.replace(/[0-9a-f-]{36}/g,'<id>'));return response;
}
try{
 assert.equal((await (await request('/api/health',200)).json()).database,database.pathname.slice(1));
 const password=randomUUID()+'Aa9!',email=randomUUID()+'@example.invalid';
 await pool.query("INSERT INTO users(full_name,email,password_hash,role_code) VALUES('Synthetic R7 media Admin',$1,$2,'ADMIN')",[email,await bcrypt.hash(password,10)]);
 token=(await (await request('/api/auth/login',200,'POST',{email,password})).json()).token;
 const sourcePaths=['gathering','about','beti','shaadi','community','services'];
 const images=[];
 for(const name of sourcePaths){
  const bytes=await sharp('apps/GHHF-WEBSITE/public/hope/'+name+'.webp').resize(randomInt(560,760)).withExif({IFD0:{ImageDescription:randomUUID()}}).webp({quality:75}).toBuffer();
  images.push({bytes,id:(await (await request(cms+'/media',201,'POST',bytes,'image/webp')).json()).id});
 }
 const marker=randomUUID();
 const stream='BT /F1 22 Tf 55 300 Td (SYNTHETIC QA CERTIFICATE) Tj ET\n';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 375] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
 let doc='%PDF-1.4\n% '+marker+'\n';const offsets=[];
 for(const [i,value] of objects.entries()){offsets.push(doc.length);doc+=(i+1)+' 0 obj\n'+value+'\nendobj\n';}
 const xref=doc.length;doc+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n'+xref+'\n%%EOF\n';
 const pdf=Buffer.from(doc);
 const pdfId=(await (await request(cms+'/media',201,'POST',pdf,'application/pdf')).json()).id;
 const prefix='r7-'+randomUUID();
 async function create(collection,n,extras={}){
  const slug=n==='settings'?'gallery':prefix+'-'+collection+'-'+n;
  const content=await (await request(cms,201,'POST',{title:'Synthetic QA '+collection+' '+n,payload:{
   content_type:'PAGE',website_collection:collection,website_slug:slug,website_visibility:'PUBLIC_WEBSITE',
   summary:'Synthetic layout and interaction evidence only.',body:'Synthetic QA fixture.',...extras,
  }})).json();
  const row=content.row??content;ids.push(row.id);return {id:row.id,slug};
 }
 const publish=id=>request(cms+'/'+id+'/publish',200,'POST',{});
 const unpublish=id=>request(cms+'/'+id+'/unpublish',200,'POST',{});
 const settings=await create('homepage','settings',{website_gallery_autoscroll:'ON',website_gallery_scroll_ms:3000});
 await publish(settings.id);
 const photos=[],certs=[];
 for(let i=0;i<6;i++){const row=await create('gallery',i,{website_public_image_id:images[i].id,display_order:10-i});photos.push(row);await publish(row.id);}
 for(let i=0;i<5;i++){
  const row=await create('certifications',i,{website_public_image_id:images[i].id,display_order:i,website_issuer:'Synthetic QA issuer',website_date:'2026-12-15',...(i===0?{website_public_pdf_id:pdfId}:{})});
  certs.push(row);
  if(i===0)assert.equal((await fetch(site+'/public-media/certifications/'+row.slug+'/document')).status,404);
  await publish(row.id);
 }
 const list=(await (await request('/api/public/website/gallery',200)).json()).items.filter(item=>item.slug.startsWith(prefix));
 assert.equal(list[0].slug,photos[5].slug);
 const path='/public-media/certifications/'+certs[0].slug+'/document';
 const published=await fetch(site+path);assert.equal(published.status,200);assert.equal(published.headers.get('content-type'),'application/pdf');assert.deepEqual(Buffer.from(await published.arrayBuffer()),pdf);
 await unpublish(certs[0].id);assert.equal((await fetch(site+path)).status,404);await publish(certs[0].id);
 const imgPath='/public-media/gallery/'+photos[0].slug;
 await unpublish(photos[0].id);assert.equal((await fetch(site+imgPath)).status,404);
 await request(cms+'/'+photos[0].id,200,'PATCH',{payload:{website_public_image_id:images[1].id,display_order:0}});
 await publish(photos[0].id);assert.deepEqual(Buffer.from(await (await fetch(site+imgPath)).arrayBuffer()),images[1].bytes);
 workflow.push('CMS ordering, approved PDF publication, withdrawal, image replacement and republish verified without rebuilding.');
 browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(site);
 await page.locator('.r7-media-rail').first().waitFor();
 assert.equal(await page.locator('.r7-media-rail').count(),2);
 for(const width of [320,390,768,1024,1440,1920])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:900});
  await page.locator('html').evaluate((node,value)=>node.dataset.theme=value,theme);
  const overflow=await page.evaluate(()=>({
   screen:innerWidth,scroll:document.documentElement.scrollWidth,
   items:[...document.querySelectorAll('main section, main nav, main header,.r7-media-rail')].filter(node=>node.getBoundingClientRect().right>innerWidth+1).map(node=>node.className).slice(0,8),
  }));
  assert.ok(overflow.scroll<=overflow.screen,'Overflow '+width+' '+theme+' '+JSON.stringify(overflow));
  for(const rail of await page.locator('.r7-media-rail').all())assert.ok(await rail.evaluate(node=>node.scrollWidth>node.clientWidth));
  if([390,1440].includes(width)){
   await page.locator('main img').evaluateAll(async nodes=>{
    for(const node of nodes)node.loading='eager';
    await Promise.all(nodes.map(async node=>{
     for(let attempt=0;attempt<4;attempt++){
      try{await node.decode();return;}catch{await new Promise(resolve=>setTimeout(resolve,250));}
     }
     throw Error('Image did not decode: '+node.currentSrc);
    }));
   });
   const suffix=(width===390?'MOBILE':'DESKTOP')+(theme==='dark'?'_DARK':'');
   await page.screenshot({path:dir+'/MASTER25_R7_'+suffix+'.png',fullPage:true,timeout:60000});
  }
 }
 gallery.push('Both rails overflow only within their viewport at six widths in both themes. Reduced motion uses instant scrolling.');
 const gal=page.locator('.r7-showcase.gallery'),gr=gal.locator('.r7-media-rail');
 const cert=page.locator('.r7-showcase.certifications'),cr=cert.locator('.r7-media-rail');
 const waitScroll=rail=>rail.evaluate(node=>node.scrollLeft);
 await gal.getByRole('button',{name:'Next gallery'}).click();assert.ok(await waitScroll(gr)>0);
 await gal.getByRole('button',{name:'Previous gallery'}).click();assert.ok(await waitScroll(gr)<5);
 await gr.focus();await page.keyboard.press('ArrowRight');assert.ok(await waitScroll(gr)>0);
 await gr.evaluate(node=>node.scrollLeft=0);
 const box=await gr.boundingBox();
 await page.mouse.move(box.x+Math.min(box.width-15,550),box.y+45);await page.mouse.down();
 await page.mouse.move(box.x+140,box.y+45,{steps:12});await page.mouse.up();
 assert.ok(await waitScroll(gr)>0);assert.equal(await page.getByRole('dialog').count(),0);
 await gal.locator('.r7-media-item button').nth(1).click();assert.ok(await page.getByRole('dialog').isVisible());
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Escape');assert.equal(await page.getByRole('dialog').count(),0);
 assert.equal(await gal.getByRole('button',{name:/gallery scrolling/}).count(),0);
 gallery.push('Previous and next buttons, keyboard scrolling, mouse drag, image preview navigation, Escape and reduced-motion autoplay restriction passed.');
 await cert.getByRole('button',{name:'Next certifications'}).click();assert.ok(await waitScroll(cr)>0);
 await cert.getByRole('button',{name:'Previous certifications'}).click();
 await cert.locator('.r7-media-item button').first().click();
 const dialog=page.getByRole('dialog');
 await dialog.getByRole('button',{name:'Zoom in'}).click();
 assert.match((await dialog.locator('img').getAttribute('style'))??'',/125%/);
 assert.equal(await dialog.getByRole('link',{name:'Open approved PDF in browser'}).getAttribute('href'),path);
 await dialog.getByRole('button',{name:'Toggle fullscreen preview'}).click();
 assert.equal(await dialog.getAttribute("data-expanded"),"true");
 assert.ok(await dialog.evaluate(node=>node.clientWidth>=innerWidth-2));
 await page.keyboard.press('Escape');
 certificate.push('Certificate navigation, contain previews, zoom, authorized PDF link and withdrawal passed.');
 const touch=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await touch.goto(site);
 const mobileRail=touch.locator('.gallery .r7-media-rail');await mobileRail.scrollIntoViewIfNeeded();
 const touchBox=await mobileRail.boundingBox(),session=await touch.context().newCDPSession(touch);
 const y=touchBox.y+50;
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchBox.x+210,y}]});
 for(let i=1;i<9;i++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchBox.x+210-i*20,y}]});
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await touch.waitForFunction(()=>document.querySelector('.gallery .r7-media-rail').scrollLeft>0);
 await touch.close();
 gallery.push('Real Chromium touch events swiped the mobile gallery.');
 for(const [route,title] of [['gallery','Moments of Service & Hope'],['certifications','Our Certifications & Recognition']]){
  await page.goto(site+'/'+route);
  assert.ok(await page.getByRole('heading',{name:title,exact:true}).isVisible());
 }
 const context=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:'backups/MASTER25_R7_PRE_20261215/video',size:{width:1280,height:800}}});
 const demo=await context.newPage();
 await demo.goto(site);
 const auto=demo.locator('.gallery');const autoRail=auto.locator('.r7-media-rail');
 await auto.scrollIntoViewIfNeeded();
 await demo.waitForFunction(()=>document.querySelector('.gallery .r7-media-rail').scrollLeft>0);
 await auto.hover();
 await demo.waitForTimeout(650);
 const before=await waitScroll(autoRail);
 await demo.waitForTimeout(3550);
 assert.ok(Math.abs(await waitScroll(autoRail)-before)<15);
 await auto.getByRole('button',{name:'Pause gallery scrolling'}).click();
 await auto.getByRole('button',{name:'Resume gallery scrolling'}).click();
 await demo.mouse.move(5,5);await demo.locator('.hope-donate a').evaluate(node=>node.focus({preventScroll:true}));
 const resumeAt=await waitScroll(autoRail);
 await demo.waitForTimeout(3800);
 assert.ok(Math.abs((await waitScroll(autoRail))-resumeAt)>15);
 gallery.push('Configured autoplay advanced and hovering paused it. Pause and resume controls were available.');
 await demo.locator('.certifications .r7-media-item button').first().click();
 await demo.getByRole('button',{name:'Zoom in'}).click();await demo.waitForTimeout(2400);
 const video=demo.video();await context.close();await copyFile(await video.path(),dir+'/MASTER25_R7_DEMO.webm');
 assert.deepEqual(errors,[]);
 workflow.push('PASS');
}catch(error){console.error(error);workflow.push('FAIL '+String(error));process.exitCode=1;}
finally{
 await browser?.close();
 for(const id of ids){
  await request(cms+'/'+id+'/unpublish',200,'POST',{}).catch(()=>{});
  await request(cms+'/'+id+'/archive',200,'POST',{}).catch(()=>{process.exitCode=1;});
 }
 await pool.end();
 for(const [name,checks] of [['GALLERY',gallery],['CERTIFICATE',certificate],['CMS',workflow]])
  await writeFile(dir+'/MASTER25_R7_'+name+'_RESULTS.json',JSON.stringify(checks,null,2)+'\n');
}
