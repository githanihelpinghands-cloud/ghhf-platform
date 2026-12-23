// Server-side configuration. Request parameters never choose backend origins.
export function configuredOrigin(name:string):string|undefined {
 const raw=process.env[name]; if(!raw)return;
 try {
  const url=new URL(raw);
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/')return;
  const local=['localhost','127.0.0.1'].includes(url.hostname);
  if(url.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&local&&url.protocol==='http:'))return;
  return url.origin;
 }catch{return;}
}
export function dashboardOrigin(){return configuredOrigin('GHHF_DASHBOARD_ORIGIN')||
 (process.env.NODE_ENV!=='production'?'http://localhost:5174':'');}
