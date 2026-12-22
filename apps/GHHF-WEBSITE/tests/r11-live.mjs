import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const port=process.argv[2],qa=port==='3001',url='http://localhost:'+port,dir='../../releases/MASTER25_R11_R2_CODEX_FINAL_20261218_094837/',out=dir+(qa?'screenshots/qa-':'MASTER25_R10_')
const b=await chromium.launch({args:['--disable-gpu']}),p=await b.newPage(),errors=[],checks=[]
p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6500)
const ok=x=>{checks.push(x);console.log(x)}
try{
await p.goto(url)
const g=p.locator('.gallery .r7-media-item .frame-image-button'),c=p.locator('.certifications .r7-media-item .cert-frame-document-button'),d=p.locator('dialog[open]')
await expect(g.first()).toBeVisible();await expect(c.first()).toBeVisible()
for(const width of [1440,390,768,1920]){
await p.setViewportSize({width,height:width===390?844:1000})
for(const theme of ['light','dark']){
if(await p.evaluate(()=>document.documentElement.dataset.theme)!==theme)await p.locator('.theme-switch').click()
await expect(p.locator('html')).toHaveAttribute('data-theme',theme)
for(const [name,btn] of [['GALLERY',g],['CERTIFICATIONS',c]]){
const section=p.locator('.r7-showcase.'+name.toLowerCase())
await section.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}))
await p.waitForTimeout(420)
const img=btn.locator('img').first()
await img.evaluate(e=>e.decode())
expect(await img.evaluate(e=>e.naturalWidth>0&&e.clientWidth>0)).toBe(true)
if(name==='CERTIFICATIONS')await expect(img).toHaveCSS('object-fit','contain')
expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
if([390,1440].includes(width)&&(theme==='light'||(width===1440&&name==='CERTIFICATIONS')))await p.screenshot({timeout:20000,path:out+(theme==='dark'?'DARK_THEME':name+(width===390?'_MOBILE':'_DESKTOP'))+'.png'})
}
ok(width+' '+theme+' frames, image decode and page width')
}}
if(qa){
for(const i of [1,2]){
const img=c.nth(i).locator('img');await img.evaluate(e=>e.decode())
expect(await img.evaluate(e=>e.naturalWidth>e.naturalHeight)).toBe(i===2)
await expect(img).toHaveCSS('object-fit','contain')
}
ok('portrait and landscape')
}
for(const btn of [g.first(),c.nth(qa?1:0)]){
await btn.press('Enter');await expect(d).toBeVisible()
await d.locator('img').evaluate(e=>e.decode())
await d.locator('[aria-label="Toggle fullscreen preview"]').click()
await expect(d).toHaveAttribute('data-expanded','true')
if(await d.locator('[aria-label="Zoom in"]').count()){
await d.locator('[aria-label="Zoom in"]').click()
await expect(d.locator('img')).toHaveJSProperty('complete',true)
expect(await d.locator('img').evaluate(e=>e.style.width)).toBe('125%');ok('zoom')
}
await p.keyboard.press('Escape');await expect(d).toHaveCount(0)
}
ok('keyboard and both fullscreen viewers')
if(qa){
await p.setViewportSize({width:390,height:844})
for(const rail of await p.locator('.r7-media-rail').all()){
await rail.evaluate(e=>e.scrollTo({left:0,behavior:'instant'}));await rail.press('ArrowRight')
await expect.poll(()=>rail.evaluate(e=>e.scrollLeft)).toBeGreaterThan(10)
}
ok('horizontal scroll')
}
await p.setViewportSize({width:1440,height:900})
await p.locator('.registration-dropdown button').press('ArrowDown')
await expect(p.locator('#registration-links a:visible')).toHaveCount(2)
for(const kind of ['membership','agent']){
await p.goto(url+'/'+kind+'-registration');await expect(p.locator('form.registration-form')).toBeVisible()
}
ok('registration dropdown and both forms')
expect(errors).toEqual([])
}finally{fs.writeFileSync(dir+port+'.json',JSON.stringify({port,checks,errors},null,2));await b.close()}

