import {publicApiUrl,slugPattern} from '../../../../../lib/public-data';

export async function GET(_request:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 if(slug.length>100||!slugPattern.test(slug))return new Response(null,{status:404});
 const url=publicApiUrl('certifications/'+slug+'/document');
 if(!url)return new Response(null,{status:404});
 try{
  const source=await fetch(url,{signal:AbortSignal.timeout(4000),redirect:'error',cache:'no-store'});
  if(!source.ok||source.headers.get('content-type')!=='application/pdf')return new Response(null,{status:404});
  return new Response(source.body,{headers:{
   'Content-Type':'application/pdf','Content-Disposition':'inline; filename="certificate.pdf"',
   'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
  }});
 }catch{return new Response(null,{status:502});}
}
