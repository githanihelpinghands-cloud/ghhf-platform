import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import sharp from 'sharp';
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
let media;
const payload={website_visibility:'PUBLIC_WEBSITE',website_collection:'projects',website_slug:slug,
  content_type:'PROJECT',summary:'Synthetic project summary for isolated QA',body:'Synthetic project details',website_featured:'FEATURED',display_order:5,website_location:'Synthetic QA location',private_note:'Private fixture must not appear'};
try{
 const health=await api('/api/health',200);
 assert.equal(health.database,url.pathname.slice(1));
 const email=randomUUID()+'@example.invalid',password=randomUUID()+'Aa9!';
 await pool.query("INSERT INTO users(full_name,email,password_hash,role_code) VALUES('Synthetic MASTER25 website Admin',$1,$2,'ADMIN')",[email,await bcrypt.hash(password,10)]);
 token=(await api('/api/auth/login',200,'POST',{email,password})).token;
 const [r,g,b]=randomBytes(3);
 const image=await sharp({create:{width:79,height:83,channels:3,background:{r,g,b}}}).png().toBuffer();
 const upload=await fetch(base+'/api/workspaces/cms/media',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'image/png','X-File-Name':'synthetic-r2.png'},body:image});
 assert.equal(upload.status,201);
 media=await upload.json();
 payload.website_public_image_id=media.id;
 payload.website_image_alt='Synthetic publication evidence';
 await api(cms,401,'POST',{title:'Unauthorized',payload});
 checks.push('Unauthorized draft creation rejected');
 await api(cms,400,'POST',{title:'Invalid public content',payload:{...payload,website_slug:'../private'}},token);
 checks.push('Malformed public slug rejected');
 const draft=await api(cms,201,'POST',{title:'Synthetic website project',payload},token);
 id=draft.row?.id??draft.id;
 assert.ok(id);
 const before=await api(collection,200);
 assert.ok(!before.items.some(item=>item.slug===slug));
 assert.equal((await fetch(website+'/public-media/projects/'+slug)).status,404);
 checks.push('Draft text and image excluded from public website');
 await api(cms+'/'+id+'/publish',200,'POST',{},token);
 const published=(await api(collection,200)).items.find(item=>item.slug===slug);
 assert.deepEqual(Object.keys(published).sort(),['body','featured','image','imageAlt','location','order','slug','summary','title']);
 assert.equal(published.body,payload.body);
 assert.ok((await (await fetch(website+'/projects/'+slug)).text()).includes(payload.body));
 const mediaResponse=await fetch(website+'/public-media/projects/'+slug);
 assert.equal(mediaResponse.status,200);
 assert.equal(mediaResponse.headers.get('content-type'),'image/png');
 assert.deepEqual(Buffer.from(await mediaResponse.arrayBuffer()),image);
 const homepage=await api('/api/public/website/homepage-content',200);
 assert.ok(homepage.groups.projects.some(item=>item.slug===slug&&item.featured));
 checks.push('Featured record and allowlisted fields rendered; approved image streamed byte-identically');
 await api('/api/public/website/no-such-list',404);
 await api(cms+'/'+id+'/unpublish',200,'POST',{},token);
 assert.ok(!(await api(collection,200)).items.some(item=>item.slug===slug));
 assert.equal((await fetch(website+'/projects/'+slug)).status,404);
 assert.equal((await fetch(website+'/public-media/projects/'+slug)).status,404);
 checks.push('Unpublish removes the record, detail and image without stale cache');
}catch(error){checks.push('FAIL '+String(error));process.exitCode=1;}
finally{
 if(token&&id){
   await fetch(base+cms+'/'+id+'/unpublish',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
   await fetch(base+cms+'/'+id+'/archive',{method:'POST',headers:{Authorization:'Bearer '+token}}).catch(()=>{});
 }
 await pool.end();
 await writeFile('releases/MASTER25_R4_20261215/MASTER25_R4_CMS_RESULTS.json',JSON.stringify(checks,null,2)+'\n');
}


