import {z} from 'zod';
import {configuredOrigin} from './deployment-origins';

export const collectionKeys = ['management','team','projects','impact','gallery','news','achievements','certifications','testimonials','transparency','beti-yojana','shaadi-yojana','campaigns','events','contact','announcements','hero','homepage','work','about','president','mission','objectives','solutions','company','social','navigation','footer','seo'] as const;
export type Collection = typeof collectionKeys[number];
export const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const publicRecord=z.object({
  slug:z.string().regex(slugPattern).max(100),
  title:z.string().min(1).max(180),
  summary:z.string().max(600),
  body:z.string().max(12000).optional(),
  featured:z.boolean().optional(),visible:z.boolean().optional(),image:z.boolean().optional(),document:z.boolean().optional(),issuer:z.string().max(180).optional(),autoScroll:z.boolean().optional(),scrollMs:z.number().int().min(3000).max(20000).optional(),
  order:z.number().int().min(0).max(1000).optional(), metric:z.number().int().min(0).max(1e9).optional(),
  progress:z.number().int().min(0).max(100).optional(),
   imageAlt:z.string().max(180).optional(), location:z.string().max(180).optional(), status:z.string().max(180).optional(),
   titleHi:z.string().max(180).optional(), summaryHi:z.string().max(180).optional(), date:z.string().max(180).optional(), cta:z.string().max(180).optional(),href:z.string().max(180).optional(),
   mobile:z.boolean().optional(),slide_duration:z.number().int().min(1000).max(60000).optional(),
   focal:z.string().max(30).optional(),
   overlay:z.string().max(10).optional(),
   website_heading:z.string().max(180).optional(),
   website_highlighted_heading:z.string().max(180).optional(),
});
export type PublicRecord=z.infer<typeof publicRecord>&{collection:string};
const list=z.array(publicRecord).max(100);
const response=z.object({items:list});
const homepage=z.object({groups:z.record(z.string(),list)});
export const validCollection=(name:string)=>collectionKeys.includes(name as Collection);
export function publicApiUrl(path:string){
  const origin=configuredOrigin('GHHF_PUBLIC_API_ORIGIN');
  return origin?new URL('/api/public/website/'+path,origin):undefined;
}


export async function publicFetch(url:string|URL){
  for(let attempt=0;attempt<3;attempt++){
    let delay=200*(attempt+1);
    try{
      const res=await fetch(url,{signal:AbortSignal.timeout(5000),redirect:'error',cache:'no-store'});
      if(attempt===2||(![408,429].includes(res.status)&&res.status<500))return res;
      const retry=res.headers.get('retry-after');
      if(retry){
        delay=Math.max(delay,Number(retry)*1000);
        if(!Number.isFinite(delay)||delay>2000)return res;
      }
      await res.body?.cancel();
    }catch{if(attempt===2)return undefined}
    await new Promise(resolve=>setTimeout(resolve,delay));
  }
}

// Share concurrent reads and briefly cache only validated public data.
const pending=new Map<string,Promise<unknown>>();
const cache=new Map<string,{expires:number,data:unknown}>();
async function read(path:string){
  const url=publicApiUrl(path);
  if(!url)return;
  const hit=cache.get(path);
  if(hit&&hit.expires>Date.now())return hit.data;
  if(!pending.has(path)){
    pending.set(path,publicFetch(url).then(async res=>{
      if(!res?.ok)return;
      const schema=path==='homepage-content'?homepage:response;
      const parsed=schema.safeParse(await res.json());
      if(!parsed.success)return;
      cache.set(path,{data:parsed.data,expires:Date.now()+10000});
      return parsed.data;
    }).catch(()=>undefined).finally(()=>pending.delete(path)));
  }
  return pending.get(path);
}

export async function published(collection:string):Promise<{available:boolean;items:PublicRecord[]}>{
  const parsed=response.safeParse(validCollection(collection)?await read(collection):undefined);
  if(!parsed.success)return {available:false,items:[]};
  return {available:true,items:parsed.data.items.map(item=>({...item,collection}))};
}

export async function homepageContent(){
  const parsed=homepage.safeParse(await read('homepage-content'));
  const result=new Map<string,PublicRecord[]>();
  if(parsed.success){
    for(const [collection,items] of Object.entries(parsed.data.groups)){
      if(validCollection(collection))result.set(collection,items.map(item=>({...item,collection})));
    }
  }
  return result;
}

export function publicImage(record?:PublicRecord){
  return record?.image?'/public-media/'+record.collection+'/'+record.slug:undefined;
}
