import assert from 'node:assert/strict';
import {copyFile,writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
import {portals} from '../lib/site.ts';

const root='releases/MASTER25_R5_20261215';
const origin='http://127.0.0.1:3000/';
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
const report={screens:[],portalLinks:[],destinationChecks:[],errors:[]};
try{
 for(const width of [1440,1920,390])for(const theme of ['light','dark']){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.addInitScript(value=>localStorage.setItem('ghhf-theme',value),theme);
  assert.equal((await page.goto(origin)).status(),200);
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  assert.equal(await page.locator('.hope-stories').count(),0);
  assert.equal(await page.locator('.r5-solutions .r5-service').count(),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('main img').evaluateAll(async images=>{
   for(const image of images)image.loading='eager';
   await Promise.all(images.map(image=>image.decode()));
  });
  const name=width===1440&&theme==='light'?'MASTER25_R5_AFTER_DESKTOP':
   width===390&&theme==='light'?'MASTER25_R5_AFTER_MOBILE':'after-'+width+'-'+theme;
  await page.screenshot({path:root+'/'+name+'.png',fullPage:true});
  report.screens.push({width,theme,file:name+'.png'});
  if(width===1440&&theme==='light'){
   await page.getByRole('button',{name:'Login',exact:true}).click();
   for(const [role,route] of portals){
    const link=await page.getByRole('link',{name:role+' Login',exact:true}).getAttribute('href');
    assert.equal(link,'http://localhost:5174/#'+route);
    report.portalLinks.push(role);
   }
   await page.keyboard.press('Escape');
   assert.equal(await page.getByRole('button',{name:'Login',exact:true}).getAttribute('aria-expanded'),'false');
   const paths=await page.locator('main a[href^="/"]').evaluateAll(items=>[...new Set(items.map(item=>item.getAttribute('href')))]);
   for(const path of paths){
    const result=await page.request.get(new URL(path,origin).href);
    assert.equal(result.status(),200,path);
    report.destinationChecks.push({path,status:result.status()});
   }
  }
  await page.close();
 }
 const context=await browser.newContext({viewport:{width:1440,height:920},recordVideo:{dir:'backups/master25-website-runtime/r5-video',size:{width:1280,height:800}}});
 const demo=await context.newPage();
 await demo.goto(origin);
 await demo.waitForTimeout(4500);
 for(const section of ['.hope-about','.hope-band','.hope-schemes','.r5-solutions','.r5-assistance','.r5-membership','.r5-contact','.hope-donate']){
  await demo.locator(section).first().evaluate(item=>item.scrollIntoView({behavior:'smooth',block:'start'}));
  await demo.waitForTimeout(3400);
 }
 const video=demo.video();
 await context.close();
 await copyFile(await video.path(),root+'/MASTER25_R5_DEMO.webm');
 assert.deepEqual(report.errors,[]);
 report.result='PASS';
}catch(error){
 report.result='FAIL';report.error=String(error);process.exitCode=1;
}finally{
 await browser.close();
 await writeFile(root+'/browser-results.json',JSON.stringify(report,null,2)+'\n');
}
