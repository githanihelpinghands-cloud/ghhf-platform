import {chromium,expect} from '@playwright/test'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const port=process.argv[2],qa=port==='3001',url='http://localhost:'+port,dir='../../releases/MASTER25_R10_FRAMES_OF_HOPE_20261217/',out=dir+(qa?'screenshots/qa-':'MASTER25_R10_')
const b=await chromium.launch({channel:'chrome',args:['--disable-gpu']}),p=await b.newPage(),errors=[],checks=[]
p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6500)
const ok=x=>{checks.push(x);console.log(x)}
try{
await p.goto(url)
const g=p.locator('.gallery .r7-media-item .frame-image-button'),c=p.locator('.certifications .r7-media-item .cert-frame-document-button'),d=p.locator('dialog[open]')
await expect(g.first()).toBeVisible();await expect(c.first()).toBeVisible()
if(qa){
await expect(c.first().locator('.cert-pdf-placeholder')).toBeVisible()
await c.first().click()
const a=d.getByRole('link',{name:'Open approved PDF in browser'})
const href=await a.getAttribute('href')
const [popup]=await Promise.all([p.waitForEvent('popup'),a.click()])
console.log(href,popup.url());await popup.waitForURL('**/document',{waitUntil:'commit',timeout:6000})
expect(popup.url()).toBe(url+href)
const res=await p.request.get(url+href);expect(res.status()).toBe(200);expect(res.headers()['content-type']).toContain('application/pdf')
expect(createHash('sha256').update(await res.body()).digest('hex')).toBe('daa6f50d4b8f8822493be1534da46d17f6d4d3af05d61aa9bf3cce1e27c9f0c4')
await popup.waitForTimeout(1500);console.log(await popup.evaluate(()=>[document.contentType,document.body.outerHTML.slice(0,480)]),popup.frames().map(x=>x.url()))
await popup.screenshot({path:dir+'screenshots/pdf-open.png',timeout:10000});ok('approved PDF popup URL, HTTP 200, MIME and SHA256')
}}finally{await b.close()}
