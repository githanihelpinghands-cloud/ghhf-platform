import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
try{
 const context=await browser.newContext();
 const page=await context.newPage();
 const origin='http://127.0.0.1:3001';
 await page.goto(origin);
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await page.reload();
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const manifest=await context.request.get(origin+'/manifest.webmanifest').then(res=>res.json());
 for(const icon of manifest.icons)assert.equal((await context.request.get(origin+icon.src)).status(),200);
 await context.setOffline(true);
 await page.goto(origin+'/about');
 await page.getByRole('heading',{name:'You are offline'}).waitFor();
 const keys=await page.evaluate(async()=>{const cache=await caches.open('ghhf-public-offline-v1');return (await cache.keys()).map(request=>new URL(request.url).pathname);});
 assert.deepEqual(keys,['/offline.html']);
 await writeFile('releases/MASTER25_20261214_091728/qa-offline.json',JSON.stringify({result:'PASS',cachedPaths:keys,manifestIcons:manifest.icons.map(icon=>icon.sizes)},null,2)+'\n');
}finally{await browser.close();}
