import pg from '../../apps/api/node_modules/pg/lib/index.js';
import {poolOptions,MANAGED_READINESS_SQL} from '../../apps/api/src/serverlessRuntime.js';
const connectionString=process.env.GHHF_CHECK_DATABASE_URL;
if(!connectionString){console.log('NOT_CONFIGURED: managed connectivity is unverified; no connection attempted.');process.exit(0)}
let client;
try{
 const target=new URL(connectionString);
 if(target.hostname!==process.env.GHHF_EXPECTED_MANAGED_HOST||!target.hostname.endsWith('.neon.tech')||target.pathname!=='/ghhf_live')throw Error('Unexpected managed target');
 client=new pg.Client({...poolOptions({VERCEL:'1',DATABASE_URL:connectionString}),application_name:'ghhf_read_only_verification'});
 await client.connect();await client.query('BEGIN READ ONLY');await client.query("SET LOCAL statement_timeout='10s'");
 const {rows:[state]}=await client.query(MANAGED_READINESS_SQL);
 const stream=client.connection.stream;
 if(!state||state.database_name!=='ghhf_live'||state.effective_role!=='app_role'||state.login_role!=='app_role'||
 state.rolsuper||state.rolcreaterole||state.rolcreatedb||state.rolreplication||state.rolbypassrls||state.has_memberships||
 !state.fresh_installation||state.finance_ready!==true||!state.flags_locked||stream.encrypted!==true||stream.authorized!==true)throw Error('Identity, TLS or finance configuration check failed');
 await client.query('ROLLBACK');console.log('VERIFIED: TLS connection, fresh database identity, restricted API role, internal/live finance enabled and payment gateway locked. Authenticated workflows remain unverified.');
}catch(error){await client?.query('ROLLBACK').catch(()=>{});console.error('Managed connectivity not verified ('+(error.code||'TARGET_OR_STATE_CHECK_FAILED')+').');process.exitCode=1}
finally{await client?.end().catch(()=>{})}
