import {chromium} from '../../web/node_modules/playwright/index.mjs';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
const results=[];
try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},colorScheme:'light'});
  await page.goto('http://127.0.0.1:3001');
  const performance=await page.evaluate(()=>{
   const navigation=performance.getEntriesByType('navigation')[0];
   return {navigationMs:Math.round(navigation.duration),paints:Object.fromEntries(performance.getEntriesByType('paint').map(p=>[p.name,Math.round(p.startTime)]))};
  }).catch(()=>null);
  await page.locator('.humanity').scrollIntoViewIfNeeded();
  await page.locator('.humanity canvas').waitFor({timeout:12000}).catch(()=>{});
  const webgl=await page.locator('.humanity canvas').count()>0;
  const animations=await page.evaluate(()=>new Promise(resolve=>{
   const times=[];let previous=0;
   function frame(time){if(previous)times.push(time-previous);previous=time;
    if(times.length<90)requestAnimationFrame(frame);
    else{times.sort((a,b)=>a-b);resolve({medianMs:Math.round(times[45]*100)/100,p95Ms:Math.round(times[85]*100)/100});}}
   requestAnimationFrame(frame);
  }));
  results.push({width,performance,webgl,animations});await page.close();
 }
}finally{await browser.close();await writeFile('releases/MASTER25_R2_20261214/performance-local.json',JSON.stringify(results,null,2)+'\n');}
