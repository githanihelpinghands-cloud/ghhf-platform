import bcrypt from 'bcryptjs';
import {db} from './db.js';

export function maskBankHistory(value){
 if(value instanceof Date||Buffer.isBuffer(value))return value;
 if(Array.isArray(value))return value.map(maskBankHistory);
 if(!value||typeof value!=='object')return value;
 const result={...value};
 for(const key of Object.keys(result)){
  if(key==='account_number')result[key]=result[key]?'••••'+String(result[key]).slice(-4):null;
  else if(['ifsc_code','account_holder_name','payment_evidence','bank_details'].includes(key))delete result[key];
  else if(result[key]&&typeof result[key]==='object')result[key]=maskBankHistory(result[key]);
 }
 return result;
}

export async function withdrawalGateway(req,res,next){
 const op=req.params.gatewayOperation;
 const body={...(req.body||{})};
 try{
  if(op==='pay'){
   const {rows:[u]}=await db.query('SELECT password_hash FROM users WHERE id=$1 AND active',[req.user.id]);
   if(req.user.role_code!=='ADMIN'||body.confirmAction!=='pay:'+req.params.id||typeof body.reauthPassword!=='string'||!u||!await bcrypt.compare(body.reauthPassword,u.password_hash))return res.status(403).json({message:'Fresh ADMIN payment confirmation required'});
  }
  delete body.reauthPassword;delete body.confirmAction;
  if(op==='submit'){
   delete body.request_key;
   // Never accept collector or wallet identity from the caller.
   if(['sub_agent_id','user_id','collector_id','wallet_user_id','parent_agent_id'].some(k=>k in body))return res.status(400).json({message:'Requester is bound to the signed-in account'});
  }
  const key=op==='submit'?(req.get('Idempotency-Key')||req.body?.request_key):req.params.id;
  if(!/^[a-f0-9-]{36}$/i.test(key||''))return res.status(400).json({message:'Valid request key required'});
  const {rows:[r]}=await db.query('SELECT ghhf_withdraw.process($1,$2,$3,$4,$5::jsonb) AS result',[req.user.id,req.sessionId,op,key,JSON.stringify(body)]);
  const record=r.result;
  if(op==='bank-details')return res.set('Cache-Control','private, no-store').json(record);
  if(record.replay)res.set('Idempotent-Replay','true');
  return res.status(op==='submit'&&!record.replay?201:200).json(maskBankHistory(record));
 }catch(e){
  if(e.code==='42501')return res.status(403).json({message:'Withdrawal authorization denied'});
  if(e.code==='P1221'||e.code==='P1241'||e.code==='23505')return res.status(409).json({message:e.code==='23505'?'Posting already exists':e.message});
  if(e.code==='P1222')return res.status(404).json({message:e.message});
  return next(e);
 }
}
