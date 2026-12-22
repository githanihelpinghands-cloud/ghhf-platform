import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import pg from '../../api/node_modules/pg/lib/index.js';
import bcrypt from '../../api/node_modules/bcryptjs/index.js';

const base='http://127.0.0.1:4002', website='http://127.0.0.1:3001';
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.host,'127.0.0.1:5435');
assert.equal(url.pathname,'/ghhf_master26_r1_qa');
const pool=new pg.Pool({connectionString:url.href});
const checks=[];
let token, id;
async function api(path,expected,method='GET',payload,auth){
  const res=await fetch(base+path,{method,headers:{
    ...(payload!==undefined?{'Content-Type':'application/json'}:{}),
    ...(auth?{Authorization:'Bearer '+auth}:{}),
  },body:payload===undefined?undefined:JSON.stringify(payload)});
  assert.equal(res.status,expected,method+' '+path.replace(/[0-9a-f-]{36}/g,'<id>'));
  return res.json();
}
const collection='/api/public/website/projects',cms='/api/workspaces/cms';
const slug='master25-synthetic-'+randomUUID();
const payload={website_visibility:'PUBLIC_WEBSITE',website_collection:'projects',website_slug:slug,
  content_type:'PROJECT',summary:'Synthetic project summary for isolated QA',body:'Synthetic project details',private_note:'Private fixture must not appear'};
try{
 const health=await api('/api/health',200);
 assert.equal(health.database,url.pathname.slice(1));
 const email=randomUUID()+'@example.invalid',password=randomUUID()+'Aa9!';
 await pool.query("INSERT INTO users(full_name,email,password_hash,role_code) VALUES('Synthetic MASTER25 website Admin',$1,$2,'ADMIN')",[email,await bcrypt.hash(password,10)]);
 token=(await api('/api/auth/login',200,'POST',{email,password})).token;
 await api(cms,401,'POST',{title:'Unauthorized',payload});
 checks.push('Unauthorized draft creation rejected');
 await api(cms,400,'POST',{title:'Invalid public content',payload:{...payload,website_slug:'../private'}},token);
 checks.push('Malformed public slug rejected');
 const draft=await api(cms,201,'POST',{title:'Synthetic website project',payload},token);
 id=draft.row?.id??draft.id;
 assert.ok(id);
 const before=await api(collection,200);
 assert.ok(!before.items.some(item=>item.slug===slug));
 checks.push('Draft excluded from public API');
 await api(cms+'/'+id+'/publish',200,'POST',{},token);
 const published=(await api(collection,200)).items.find(item=>item.slug===slug);
 assert.deepEqual(Object.keys(published).sort(),['body','slug','summary','title']);
 assert.equal(published.body,payload.body);
 assert.ok((await (await fetch(website+'/projects/'+slug)).text()).includes(payload.body));
 checks.push('Published allowlisted record rendered on website detail route');
 await api('/api/public/website/no-such-list',404);
 await api(cms+'/'+id+'/unpublish',200,'POST',{},token);
 assert.ok(!(await api(collection,200)).items.some(item=>item.slug===slug));
 assert.equal((await fetch(website+'/projects/'+slug)).status,404);
 checks.push('Unpublish removes the record and detail without stale cache');
}catch(error){checks.push('FAIL '+String(error));process.exitCode=1;}
finally{
 if(token&&id){
   await fetch(base+cms+'/'+id+'/unpublish',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
   await fetch(base+cms+'/'+id+'/archive',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
 }
 await pool.end();
 await writeFile('releases/MASTER25_20261214_091728/qa-cms.json',JSON.stringify(checks,null,2)+'\n');
}
