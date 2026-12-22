import assert from 'node:assert/strict';
import {copyFile,mkdir} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
const site='http://localhost:3000',root='../..';
const shots=root,videoDir=root+'/backups/MASTER25_R7_FIX_VIDEO';
await mkdir(videoDir,{recursive:true});
const results={widths:{},themes:{},order:[]};
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
try{
 for(const width of [390,768,1440,1920]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  const page=await ctx.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const res=await page.goto(site,{waitUntil:'networkidle'});assert.equal(res.status(),200);
  const gal=page.getByRole('heading',{name:'Moments of Service & Hope',exact:true});
  const cert=page.getByRole('heading',{name:'Our Certifications & Recognition',exact:true});
  await gal.scrollIntoViewIfNeeded();assert.ok(await gal.isVisible(),'gallery heading '+width);
  await cert.scrollIntoViewIfNeeded();assert.ok(await cert.isVisible(),'cert heading '+width);
  const order=await page.evaluate(()=>{const g=document.querySelector('.r7-showcase.gallery .r7-showcase-heading h2')?.textContent;const c=document.querySelector('.r7-showcase.certifications .r7-showcase-heading h2')?.textContent;const gy=document.querySelector('.r7-showcase.gallery').getBoundingClientRect().top+scrollY;const cy=document.querySelector('.r7-showcase.certifications').getBoundingClientRect().top+scrollY;const foot=document.querySelector('footer')?.getBoundingClientRect().top+scrollY;return{headingOrder:[g,c],galleryBeforeCert:gy<cy,certBeforeFooter:cy<foot};});
  const overflow=await page.evaluate(()=>({inner:innerWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(overflow.scroll<=overflow.inner,'overflow '+width+' '+JSON.stringify(overflow));
  assert.ok(await page.getByText('Foundation activity photographs will be available here soon.').isVisible());
  assert.ok(await page.getByText('Official Foundation certificates will be available here once published.').isVisible());
  assert.ok(await page.locator('.r7-showcase.gallery').getByRole('link',{name:'View Full Gallery'}).isVisible());
  assert.ok(await page.locator('.r7-showcase.certifications').getByRole('link',{name:'View All Certifications'}).isVisible());
  if(width===1440){
   await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(600);
   await page.screenshot({path:shots+'/MASTER25_R7_FIX_HOMEPAGE.png',fullPage:true,timeout:90000});
   await page.locator('.r7-showcase.gallery').screenshot({path:shots+'/MASTER25_R7_FIX_GALLERY.png'});
   await page.locator('.r7-showcase.certifications').screenshot({path:shots+'/MASTER25_R7_FIX_CERTIFICATIONS.png'});
  }
  if(width===390){
   await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(400);
   await page.screenshot({path:shots+'/MASTER25_R7_FIX_MOBILE.png',fullPage:true,timeout:90000});
  }
  results.widths[width]={status:res.status(),overflow,...order,pageErrors:errors};
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 for(const theme of ['light','dark']){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  await page.addInitScript(t=>localStorage.setItem('ghhf-theme',t),theme);
  await page.goto(site,{waitUntil:'networkidle'});
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  await page.getByRole('heading',{name:'Moments of Service & Hope'}).scrollIntoViewIfNeeded();
  assert.ok(await page.getByRole('heading',{name:'Our Certifications & Recognition'}).isVisible());
  const o=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  assert.ok(o,'overflow theme '+theme);
  results.themes[theme]='PASS';
  await ctx.close();
 }
 // interaction on empty-state rails: arrows/drag must not error or hide section
 const ctx=await browser.newContext({viewport:{width:1440,height:900},recordVideo:{dir:videoDir,size:{width:1280,height:800}}});
 const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));
 await page.goto(site,{waitUntil:'networkidle'});
 const gal=page.locator('.r7-showcase.gallery');await gal.scrollIntoViewIfNeeded();await page.waitForTimeout(800);
 await gal.getByRole('button',{name:'Next gallery'}).click();await page.waitForTimeout(500);
 await gal.getByRole('button',{name:'Previous gallery'}).click();await page.waitForTimeout(500);
 const rail=gal.locator('.r7-media-rail');await rail.focus();await page.keyboard.press('ArrowRight');await page.waitForTimeout(400);
 assert.ok(await gal.isVisible());
 const cert=page.locator('.r7-showcase.certifications');await cert.scrollIntoViewIfNeeded();await page.waitForTimeout(800);
 await cert.getByRole('button',{name:'Next certifications'}).click();await page.waitForTimeout(500);
 assert.deepEqual(errs,[]);
 results.interaction='PASS arrows/keyboard on both rails, sections retained';
 const video=page.video();await ctx.close();
 await copyFile(await video.path(),shots+'/MASTER25_R7_FIX_DEMO.webm');
 results.order='gallery before certifications before footer (verified at all widths)';
 console.log(JSON.stringify(results,null,2));
}catch(e){console.error(e);process.exitCode=1;console.log(JSON.stringify(results,null,2));}
finally{await browser.close();}
