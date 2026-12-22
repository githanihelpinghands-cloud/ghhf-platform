import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const reference=readFileSync(resolve(process.cwd(),'../../GHHF_Hope_Loader.html'),'utf8');
const logo=reference.match(/src="(data:image\/webp;base64,[^"]+)"/)![1];
test.use({baseURL:process.env.LOADER_TEST_URL||'http://localhost:3000'});

async function watch(page:Page){
 await page.addInitScript(()=>{
  const log:{event:string;name:string;elapsed:number;at:number}[]=[];
  Object.assign(window,{introEvents:log});
  for(const event of ['animationstart','animationend']){
    document.addEventListener(event,e=>{
      const a=e as AnimationEvent;
      if(a.animationName.startsWith('hope-'))log.push({event,name:a.animationName,elapsed:a.elapsedTime*1000,at:performance.now()});
    });
  }
 });
 await page.goto('/',{waitUntil:'commit'});
 await page.locator('.hope-loader').waitFor({state:'visible'});
}
async function finish(page:Page){
 await expect(page.locator('.hope-loader')).toBeHidden({timeout:5000});
 return page.evaluate(()=>(window as any).introEvents as {event:string;name:string;elapsed:number;at:number}[]);
}
for(const [width,height] of [[1366,768],[390,844]]){
 test('Approved logo, quote, gold line and curtain '+width,async({page},info)=>{
  await page.setViewportSize({width,height});await watch(page);
  const state=await page.locator('.hope-loader').evaluate(el=>{
    const img=el.querySelector('img')!;
    const line=el.querySelector('.loader-track')!;
    const bar=getComputedStyle(line,'::before');
    const rect=line.getBoundingClientRect();
    const curtain=getComputedStyle(el);
    return {src:img.getAttribute('src'),logo:img.naturalWidth,text:el.textContent,
      height:rect.height,bottom:innerHeight-rect.bottom,color:bar.backgroundColor,
      duration:bar.animationDuration,delay:curtain.animationDelay,slide:curtain.animationDuration,
      width:el.getBoundingClientRect().width};
  });
  expect(state.src===logo).toBe(true);expect(state.logo).toBeGreaterThan(0);
  for(const text of ['Githani Helping Hand Foundation','Kindness changes lives.','दयालुता जीवन बदलती है।'])expect(state.text).toContain(text);
  expect(state.width).toBe(width);expect(state.height).toBe(3);expect(state.bottom).toBeGreaterThanOrEqual(18);expect(state.bottom).toBeLessThanOrEqual(32);
  expect(state.color).toBe('rgb(242, 203, 121)');expect(state.duration).toBe('1.8s');expect(state.delay).toBe('1.8s');expect(state.slide).toBe('0.26s');
  await page.screenshot({path:info.outputPath('intro.png'),animations:'allow'});
  const events=await finish(page);
  const start=events.find(x=>x.name==='hope-progress'&&x.event==='animationstart')!;
  const exit=events.find(x=>x.name==='hope-curtain'&&x.event==='animationstart')!;
  const done=events.find(x=>x.name==='hope-curtain'&&x.event==='animationend')!;
  expect(events.find(x=>x.name==='hope-progress'&&x.event==='animationend')?.elapsed).toBe(1800);
  expect(done.elapsed).toBe(260);
  console.log(width,'observed hold',Math.round(exit.at-start.at),'slide',Math.round(done.at-exit.at));
  await expect(page.locator('main h1').first()).toBeVisible();
 });
}
test('Static reduced motion for 1800 ms',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await watch(page);
 const state=await page.locator('.hope-loader').evaluate(el=>[getComputedStyle(el).animationDelay,getComputedStyle(el).transform,getComputedStyle(el.querySelector('.loader-track')!,'::before').animationName]);
 expect(state).toEqual(['1.8s','none','none']);
 const events=await finish(page);
 expect(events.some(e=>e.name==='hope-curtain'||e.name==='hope-progress')).toBe(false);
 expect(events.some(e=>e.name==='hope-hide'&&e.event==='animationend')).toBe(true);
});
test('Full refresh replays once',async({page})=>{
 await watch(page);await finish(page);await page.reload({waitUntil:'commit'});
 await expect(page.locator('.hope-loader')).toBeVisible();
 const e=await finish(page);expect(e.filter(x=>x.name==='hope-progress'&&x.event==='animationstart')).toHaveLength(1);
});
test('Internal navigation stays immediate',async({page})=>{
 await watch(page);await finish(page);
 await page.evaluate(()=>Object.assign(window,{sameDocument:true}));
 await page.locator('a[href="/about"]:visible').last().click();
 await page.waitForURL('**/about');expect(await page.evaluate(()=>(window as any).sameDocument)).toBe(true);
 await expect(page.locator('.hope-loader')).toBeHidden();
 expect(await page.evaluate(()=>(window as any).introEvents.filter((x:any)=>x.name==='hope-progress'&&x.event==='animationstart').length)).toBe(1);
});
test('Content behind intro, no broken static assets or React errors',async({page})=>{
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.name));
 page.on('console',m=>{if(m.type()==='error'&&/React|hydrat/i.test(m.text()))errors.push(m.text())});
 page.on('response',r=>{if(r.status()>=400&&r.url().includes('_next/static'))errors.push(String(r.status()))});
 await watch(page);await expect(page.locator('main')).toBeAttached();
 await expect(page.locator('.hope-loader')).toBeVisible();await finish(page);
 expect(errors).toEqual([]);
});
