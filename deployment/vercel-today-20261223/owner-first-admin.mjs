import pg from '../../apps/api/node_modules/pg/lib/index.js';
import bcrypt from '../../apps/api/node_modules/bcryptjs/index.js';
import readline from 'node:readline/promises';
import {poolOptions} from '../../apps/api/src/serverlessRuntime.js';
const {stdin,stdout}=process;
if(process.argv.slice(2).join(' ')!=='--owner-approved-first-admin'||!stdin.isTTY||!stdout.isTTY||!process.env.GHHF_OWNER_DATABASE_URL){
 console.error('Explicit owner approval, interactive terminal and GHHF_OWNER_DATABASE_URL required. No defaults.');process.exit(2);
}
function hidden(prompt){return new Promise((resolve,reject)=>{stdout.write(prompt);let value='';stdin.setRawMode(true);stdin.resume();stdin.setEncoding('utf8');
 const finish=()=>{stdin.off('data',input);stdin.setRawMode(false);stdin.pause();stdout.write('\n')};
 function input(chunk){for(const ch of chunk){if(ch==='\u0003'){finish();reject(Error('Cancelled'));return}if(ch==='\r'||ch==='\n'){finish();resolve(value);return}if(ch==='\u007f'||ch==='\b')value=value.slice(0,-1);else if(ch>=' ')value+=ch}}stdin.on('data',input)});}
let client;
try{
 const url=new URL(process.env.GHHF_OWNER_DATABASE_URL);
 if(!url.hostname.endsWith('.neon.tech')||url.hostname.includes('-pooler')||url.pathname!=='/ghhf_live')throw Error('Direct managed fresh target required');
 const questions=readline.createInterface({input:stdin,output:stdout});
 const name=(await questions.question('Owner-chosen administrator full name: ')).trim();
 const email=(await questions.question('Owner-chosen administrator email: ')).trim().toLowerCase();questions.close();
 if(name.length<2||name.length>150||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Invalid owner input');
 const password=await hidden('Owner-chosen password (hidden): '),confirmation=await hidden('Repeat password (hidden): ');
 if(password!==confirmation||password.length<16||Buffer.byteLength(password)>72||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))throw Error('Password policy failed');
 const passwordHash=await bcrypt.hash(password,12);
 client=new pg.Client({...poolOptions({VERCEL:'1',DATABASE_URL:url.toString()}),application_name:'ghhf_owner_first_admin'});
 await client.connect();await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='5s'");await client.query("SET LOCAL statement_timeout='15s'");
 const {rows:[identity]}=await client.query('SELECT current_database() AS db,rolcreaterole FROM pg_roles WHERE rolname=session_user');
 if(identity.db!=='ghhf_live'||!identity.rolcreaterole)throw Error('Provisioning connection required');
 await client.query('GRANT ghhf_owner TO CURRENT_USER WITH INHERIT TRUE, SET TRUE');
 await client.query('SELECT pg_advisory_xact_lock(23122026)');await client.query('LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE');
 const {rows:[state]}=await client.query(`SELECT
 EXISTS(SELECT FROM ghhf_deployment.installation WHERE singleton AND release='fresh-20261223' AND NOT historical_records_imported) AS fresh,
 EXISTS(SELECT FROM public.users) AS populated,
 EXISTS(SELECT FROM public.financial_settings WHERE id=1 AND NOT internal_finance_enabled AND NOT live_finance_enabled) AS locked,
 EXISTS(SELECT FROM public.feature_flags WHERE enabled) AS enabled`);
 if(!state.fresh||state.populated||!state.locked||state.enabled)throw Error('Empty locked installation required');
 const {rows:[admin]}=await client.query(`INSERT INTO public.users(full_name,email,password_hash,role_code,active) VALUES($1,$2,$3,'ADMIN',true) RETURNING id`,[name,email,passwordHash]);
 await client.query(`INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,metadata) VALUES($1,'FIRST_ADMIN_OWNER_CREATED','USER',$1,'{"method":"approved_interactive_managed_ceremony"}'::jsonb)`,[admin.id]);
 await client.query('REVOKE ghhf_owner FROM CURRENT_USER');await client.query('COMMIT');
 console.log('First administrator created by owner input. No credentials printed; Financial Activation remains locked.');
}catch(error){await client?.query('ROLLBACK').catch(()=>{});console.error('Owner ceremony refused or failed ('+(error.code||'VALIDATION_FAILED')+').');process.exitCode=1}
finally{await client?.end().catch(()=>{})}
