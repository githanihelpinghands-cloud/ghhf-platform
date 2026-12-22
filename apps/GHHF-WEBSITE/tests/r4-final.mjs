import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
const url='http://127.0.0.1:3000/';
const release='releases/MASTER25_R4_20261215';
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
const results=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const res=await page.goto(url);
 assert.equal(res.status(),200);
 const css=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--gold').trim());
 assert.equal(css,'#825808');
 await page.locator('.hope-hero img').evaluate(image=>image.decode());
 for(const [width,theme] of [[1440,'light'],[390,'dark']]){
  await page.setViewportSize({width,height:900});
  await page.locator('html').evaluate((root,value)=>root.dataset.theme=value,theme);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:release+'/'+(width===1440?'DESKTOP':'MOBILE')+'_'+theme.toUpperCase()+'_SCREENSHOTS/final-primary.png',fullPage:true});
 }
 await page.setViewportSize({width:1440,height:900});
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.locator('.hope-band').first().scrollIntoViewIfNeeded();
 const intervals=await page.evaluate(()=>new Promise(resolve=>{
  const frames=[];let last=0;
  const tick=now=>{if(last)frames.push(now-last);last=now;
    if(frames.length<110)requestAnimationFrame(tick);
    else{frames.sort((a,b)=>a-b);resolve({medianMs:Math.round(frames[55]*10)/10,p95Ms:Math.round(frames[104]*10)/10});}
  };requestAnimationFrame(tick);
 }));
 results.push({contrastCss:css,desktopAndMobile:true,intervals});
}finally{
 await browser.close();
 await writeFile(release+'/animation-local.json',JSON.stringify(results,null,2)+'\n');
}
