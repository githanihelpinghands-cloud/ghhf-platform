import assert from 'node:assert/strict';
import {copyFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
import {pages,portals} from '../lib/site.ts';
const release='releases/MASTER25_R4_20261215';
const base=process.env.MASTER25_R4_SITE??'http://127.0.0.1:3001';
const dashboard=base.endsWith('3000')?'5174':'5175';
const routeResults=[];
const navResults={widths:[],roles:[],errors:[],interaction:[]};
let browser;
try{
 browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
 const ctx=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'light',recordVideo:{dir:'backups/master25-website-runtime/r4-video',size:{width:1280,height:800}}});
 const page=await ctx.newPage();
 const start=Date.now();
 page.on('pageerror',error=>navResults.errors.push(error.message));
 async function home(){
  const response=await page.goto(base);
  assert.equal(response.status(),200);
  await page.locator('.hero-frame img').waitFor();
  await page.locator('.hero-frame img').evaluate(image=>image.decode());
 }
 await home();
 const links=await page.locator('main a[href^="/"]').evaluateAll(nodes=>[...new Set(nodes.map(node=>node.getAttribute('href')))]);
 for(const path of [...new Set([...links,...Object.keys(pages).map(path=>'/'+path),'/hi'])]){
  const response=await ctx.request.get(base+path);
  routeResults.push({path,status:response.status()});
  assert.equal(response.status(),200,path);
 }
 for(const width of [320,360,390,414,768,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow at '+width);
  assert.equal(await page.locator('main .portal, main a[href*=":517"]').count(),0);
  navResults.widths.push({width,overflow:false});
 }
 await page.setViewportSize({width:1440,height:900});
 const login=page.getByRole('button',{name:'Login',exact:true});
 await login.focus();
 await page.keyboard.press('ArrowDown');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Admin Login');
 await page.keyboard.press('End');
 assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),'Member Login');
 await page.keyboard.press('Escape');
 assert.equal(await login.getAttribute('aria-expanded'),'false');
 assert.ok(await login.evaluate(node=>node===document.activeElement));
 await login.click();
 await page.locator('.hero-copy h1').click();
 assert.equal(await login.getAttribute('aria-expanded'),'false');
 navResults.interaction.push('Arrow Down, End, Escape, restored focus, outside pointer');
 await login.click();
 const roleContext=await browser.newContext({reducedMotion:'reduce'});
 const rolePage=await roleContext.newPage();
 try{
  for(const [role,path] of portals){
   const href=await page.getByRole('link',{name:role+' Login',exact:true}).getAttribute('href');
   assert.equal(href,'http://localhost:'+dashboard+'/#'+path);
   const res=await rolePage.goto(href);
   if(res)assert.equal(res.status(),200);
   await rolePage.locator('input[type=password]').first().waitFor({timeout:15000});
   navResults.roles.push({role,href,signInRendered:true});
  }
 }finally{await roleContext.close();}
 await page.keyboard.press('Escape');
 const shot=(width,theme)=>page.screenshot({path:release+'/'+(width>700?'DESKTOP':'MOBILE')+'_'+theme.toUpperCase()+'_SCREENSHOTS/homepage.png',fullPage:true,animations:'disabled'});
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900});
  await home();
  await page.locator('html').evaluate(el=>el.dataset.theme='light');
  await shot(width,'light');
  await page.getByRole('button',{name:'Toggle light or dark theme'}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await shot(width,'dark');
 }
 await page.getByRole('button',{name:'Menu',exact:true}).click();
 await login.click();
 assert.ok(await page.getByRole('link',{name:'Member Login',exact:true}).isVisible());
 await page.screenshot({path:release+'/MOBILE_DARK_SCREENSHOTS/login.png'});
 navResults.interaction.push('Mobile Menu and expandable Login');
 assert.equal(await page.getByRole('button',{name:'Pause animation'}).isVisible(),false);
 navResults.interaction.push('Reduced-motion control hidden');
 assert.deepEqual(navResults.errors,[]);
 await page.goto(base+'/projects');await page.screenshot({path:release+'/MOBILE_DARK_SCREENSHOTS/projects.png',fullPage:true});
 await page.setViewportSize({width:1440,height:900});
 for(const segment of ['about','work','projects','beti-yojana','shaadi-yojana','campaigns','donate','events','team','gallery','membership','contact']){
  await page.goto(base+'/'+segment);
  await page.locator('html').evaluate(el=>el.dataset.theme='light');
  await page.screenshot({path:release+'/DESKTOP_LIGHT_SCREENSHOTS/'+segment+'.png',fullPage:true});
 }
 await page.emulateMedia({reducedMotion:'no-preference'});await home();
 await page.locator('html').evaluate(el=>el.dataset.theme='light');
 const video=page.video();
 for(const section of ['.hope-about','[data-section=work]','[data-section=projects]','.hope-schemes','.hope-feature-pair','.hope-stories','.hope-donate']){
  await page.locator(section).scrollIntoViewIfNeeded();await page.waitForTimeout(1800);
 }
 if(Date.now()-start<100_000)await page.waitForTimeout(100_000-(Date.now()-start));
 await ctx.close();
 await copyFile(await video.path(),release+'/MASTER25_R4_DEMO.webm');
}catch(error){
 navResults.failure=String(error);process.exitCode=1;
}finally{
 await writeFile(release+'/MASTER25_R4_FUNCTIONAL_RESULTS.json',JSON.stringify(navResults,null,2)+'\n');
 await writeFile(release+'/MASTER25_R4_ROUTE_MATRIX.json',JSON.stringify(routeResults,null,2)+'\n');
 await browser?.close();
}

