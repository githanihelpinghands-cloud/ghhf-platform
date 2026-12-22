import assert from 'node:assert/strict';
import {copyFile,writeFile} from 'node:fs/promises';
import {_electron,chromium} from '../../web/node_modules/playwright/index.mjs';
import {pages,portals} from '../lib/site.ts';

const release='releases/MASTER25_20261214_091728';
const site='http://127.0.0.1:3001';
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
const evidence={results:[],ports:{website:3001,api:4002,dashboard:5175}};
const expect=async(label,work)=>{
 try{evidence.results.push({label,result:'PASS',data:await work()});}
 catch(error){evidence.results.push({label,result:'FAIL',error:error.message});process.exitCode=1;}
};
const measured=Date.now();
try{
 const context=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'light',
   recordVideo:{dir:'backups/MASTER25_PRE_IMPLEMENTATION_20261214_091728/browser-demo',size:{width:1200,height:750}}});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const shot=name=>page.screenshot({path:release+'/MASTER25_SCREENSHOTS/'+name+'.png',animations:'disabled'});
 await expect('Homepage render and live Three.js scene',async()=>{
   const response=await page.goto(site);
   assert.equal(response.status(),200);
   await page.getByRole('heading',{name:'Rooted in care. Growing together.'}).waitFor();
   await page.locator('canvas').waitFor({timeout:15000});
   await page.waitForTimeout(1000);
   await shot('01-home-light');
   const animation=await page.locator('.tree-canvas').screenshot();
   await page.waitForTimeout(800);
   const later=await page.locator('.tree-canvas').screenshot();
   assert.equal(animation.equals(later),false);
   await page.getByRole('button',{name:'Pause animation'}).click();
   assert.equal(await page.getByRole('button',{name:'Resume animation'}).getAttribute('aria-pressed'),'true');
   await page.getByRole('button',{name:'Resume animation'}).click();
   return {canvas:'animated',navigationMs:await page.evaluate(()=>performance.getEntriesByType('navigation')[0]?.duration)};
 });
 await expect('Theme persists across reload',async()=>{
   await page.getByRole('button',{name:'Toggle light or dark theme'}).click();
   assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
   await shot('02-home-dark');
   await page.reload();
   assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 });
 await expect('Hindi landing renders and preference persists',async()=>{
   await page.getByRole('link',{name:'हिन्दी',exact:true}).click();
   await page.waitForURL('**/hi');
   assert.equal(await page.locator('main').getAttribute('lang'),'hi');
   await shot('03-hindi');
   await page.goto(site);await page.waitForURL('**/hi');
   await page.getByRole('link',{name:'English',exact:true}).click();
   await page.waitForURL(site+'/');
 });
 await expect('Six role gateway routes in actual isolated dashboard',async()=>{
   await page.goto(site+'/login');
   await shot('04-role-gateway');
   const isolated=await browser.newContext({reducedMotion:'reduce'});
   const portal=await isolated.newPage();
   try{
     for(const [name,route] of portals){
       const url=await page.getByRole('link',{name:name+' Portal',exact:true}).getAttribute('href');
       assert.equal(url,'http://localhost:5175/#'+route);
       const response=await portal.goto(url);
       if(response) assert.equal(response.status(),200);
       await portal.locator('input[type=password]').first().waitFor();
     }
   }finally{await isolated.close();}
 });
 await expect('Six widths without horizontal overflow',async()=>{
   await page.goto(site);
   for(const width of [360,390,768,1024,1280,1440]){
     await page.setViewportSize({width,height:860});
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'width '+width);
     if(width===390){
       await page.getByRole('button',{name:'Menu',exact:true}).click();
       await page.getByRole('button',{name:'Digital services'}).click();
       assert.equal(await page.getByRole('link',{name:'Track Application'}).isVisible(),true);
       await shot('05-mobile-navigation');
       await page.keyboard.press('Escape');
     }
   }
 });
 await expect('Public route matrix, private gates and security headers',async()=>{
   const routes=[];
   for(const [path,item] of Object.entries(pages)){
     const response=await context.request.get(site+'/'+path);
     assert.equal(response.status(),200,path);
     assert.ok((await response.text()).includes(item.title.replace('’','&#x27;'))||((await response.text()).includes(item.title)),path);
     routes.push('/'+path);
   }
   const res=await context.request.get(site+'/verify-id');
   assert.equal(res.headers()['x-frame-options'],'DENY');
   assert.equal((await context.request.get(site+'/projects/nonexistent')).status(),404);
   assert.equal((await context.request.get(site+'/api/membership')).status(),404);
   assert.equal((await context.request.get(site+'/manifest.webmanifest')).status(),200);
   return routes;
 });
 await expect('Reduced motion and keyboard skip link',async()=>{
   await page.emulateMedia({reducedMotion:'reduce'});
   await page.goto(site);
   await page.keyboard.press('Tab');
   assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Skip to content');
   assert.equal(await page.getByRole('button',{name:'Pause animation'}).isVisible(),false);
 });
 evidence.pageErrors=errors;
 if(errors.length)process.exitCode=1;
 await page.goto(site+'/login');
 const recording=page.video();
 await page.waitForTimeout(Math.max(0,68000-(Date.now()-measured)));
 await context.close();
 await copyFile(await recording.path(),release+'/MASTER25_DEMO.webm');
 evidence.recording='MASTER25_DEMO.webm';
}finally{
 await writeFile(release+'/MASTER25_FUNCTIONAL_RESULTS.json',JSON.stringify(evidence,null,2)+'\n');
 await browser.close();
}
