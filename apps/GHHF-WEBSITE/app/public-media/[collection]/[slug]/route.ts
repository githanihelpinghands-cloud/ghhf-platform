import {publicFetch,publicApiUrl,slugPattern,validCollection} from '../../../../lib/public-data';

export async function GET(_request:Request,{params}:{params:Promise<{collection:string;slug:string}>}){
 const {collection,slug}=await params;
 if(!validCollection(collection)||slug.length>100||!slugPattern.test(slug))return new Response(null,{status:404});
 const url=publicApiUrl(collection+'/'+slug+'/image');
 if(!url)return new Response(null,{status:503});
 try{
  const source=await publicFetch(url+(collection==='hero'&&new URL(_request.url).searchParams.get('mobile')==='1'?'?mobile=1':''));
  if(!source?.ok)return new Response(null,{status:source?.status===404?404:503,headers:{"Cache-Control":"no-store"}});
  const type=source.headers.get('content-type')??'';
  if(!['image/jpeg','image/png','image/webp'].includes(type))return new Response(null,{status:502});
  return new Response(source.body,{headers:{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response(null,{status:502});}
}
