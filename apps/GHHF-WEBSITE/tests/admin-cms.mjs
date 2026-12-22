import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {chromium} from '../../web/node_modules/playwright/index.mjs';
import pg from '../../api/node_modules/pg/lib/index.js';
import bcrypt from '../../api/node_modules/bcryptjs/index.js';

const api='http://127.0.0.1:4002', dashboard='http://localhost:5175';
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:5435');
assert.equal(url.pathname,'/ghhf_master26_r1_qa');
const health=await fetch(api+'/api/health').then(res=>res.json());
assert.equal(health.database,url.pathname.slice(1));
const pool=new pg.Pool({connectionString:url.href});
const release='releases/MASTER25_20261214_091728';
const evidence=[];
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
try{
 const password=randomUUID()+'Aa9!';
 const {rows:[admin]}=await pool.query("INSERT INTO users(full_name,email,password_hash,role_code) VALUES('Synthetic MASTER25 CMS Admin',$1,$2,'ADMIN') RETURNING email",[randomUUID()+'@example.invalid',await bcrypt.hash(password,10)]);
 const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 const page=await context.newPage();
 await page.goto(dashboard+'/#/admin/website-command-center');
 await page.getByLabel('Email address').fill(admin.email);
 await page.getByLabel('Password',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Secure Sign In'}).click();
 await page.getByRole('heading',{name:'Website Command Center',exact:true}).first().waitFor();
 await page.getByRole('button',{name:'Create record'}).click();
 await page.getByRole('combobox',{name:/Public website visibility/}).waitFor();
 await page.screenshot({path:release+'/MASTER25_SCREENSHOTS/06-admin-website-command-center.png'});
 evidence.push('Authorized Admin opens Website Command Center and sees publication fields');
 await context.close();
}finally{
 await browser.close();await pool.end();
 await writeFile(release+'/qa-admin-cms-browser.json',JSON.stringify(evidence,null,2)+'\n');
}
