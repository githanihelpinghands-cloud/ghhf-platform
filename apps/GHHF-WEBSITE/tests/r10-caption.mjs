import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const port=process.argv[2],qa=port==='3001',url='http://localhost:'+port,dir='../../releases/MASTER25_R10_FRAMES_OF_HOPE_20261217/',out=dir+(qa?'screenshots/qa-':'MASTER25_R10_')
const b=await chromium.launch({args:['--disable-gpu']}),p=await b.newPage(),errors=[],checks=[]
p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6500)
const ok=x=>{checks.push(x);console.log(x)}
try{
await p.goto(url)
const g=p.locator('.gallery .r7-media-item .frame-image-button'),c=p.locator('.certifications .r7-media-item .cert-frame-document-button'),d=p.locator('dialog[open]')
await expect(g.first()).toBeVisible();await expect(c.first()).toBeVisible()
for(const width of [1440,390,768,1920]){
await p.setViewportSize({width,height:width===390?844:1000})
for(const theme of ['dark']){
if(await p.evaluate(()=>document.documentElement.dataset.theme)!==theme)await p.locator('.theme-switch').click()
await expect(p.locator('html')).toHaveAttribute('data-theme',theme)
for(const [name,btn] of [['GALLERY',g],['CERTIFICATIONS',c]]){
const section=p.locator('.r7-showcase.'+name.toLowerCase())
await section.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}))
await p.waitForTimeout(420)
const caption=section.locator('.r7-media-item .frame-caption,.r7-media-item .cert-frame-info').first()
await expect(caption).toHaveCSS('background-color','rgb(29, 43, 35)')
await expect(caption).toHaveCSS('background-image','none')
await btn.first().hover()
await p.waitForTimeout(450)
expect(await btn.first().evaluate(e=>e.closest('article').getBoundingClientRect().top>=e.closest('.r7-media-rail').getBoundingClientRect().top)).toBe(true)
await p.mouse.move(0,0)
const img=btn.locator('img').first()
await img.evaluate(e=>e.decode())
expect(await img.evaluate(e=>e.naturalWidth>0&&e.clientWidth>0)).toBe(true)
if(name==='CERTIFICATIONS')await expect(img).toHaveCSS('object-fit','contain')
expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
if([390,1440].includes(width)&&(theme==='light'||(width===1440&&name==='CERTIFICATIONS')))await p.screenshot({timeout:20000,path:out+(theme==='dark'?'DARK_THEME':name+(width===390?'_MOBILE':'_DESKTOP'))+'.png'})
}
ok(width+' '+theme+' frames, image decode and page width')
}}
}finally{fs.writeFileSync(dir+port+'-caption.json',JSON.stringify({port,checks,errors}));await b.close()}
