import {Mail,MapPin,Phone} from 'lucide-react';
import type {PublicRecord} from '../lib/public-data';

export function publicContactDetails(items:PublicRecord[]){
 const values=new Map(items.map(item=>[item.slug,item.summary.trim()]));
 const telephone=values.get('telephone');
 const email=values.get('email');
 const location=values.get('location');
 const channels=[['facebook','facebook.com'],['instagram','instagram.com'],['youtube','youtube.com'],['linkedin','linkedin.com']] as const;
 const socials=channels.flatMap(([name,host])=>{
  try{
   const url=new URL(values.get(name)??'');
   if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&[host,'www.'+host].includes(url.hostname)&&url.pathname!=='/')return [{name,url:url.href}];
  }catch{}
  return [];
 });
 const phone=telephone&&/^\+?[0-9][0-9 ()-]{5,20}$/.test(telephone)?telephone:undefined;
 const address=email&&/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)?email:undefined;
 return {phone,address,location,socials};
}

export function PublicContacts({items}:{items:PublicRecord[]}){
 const {phone,address,location,socials}=publicContactDetails(items);
 if(!phone&&!address&&!location&&!socials.length)return null;
 return <aside className="hope-contact-strip" aria-label="Foundation contact information"><div className="hope-shell">
  {phone&&<a href={'tel:'+phone.replace(/[^+0-9]/g,'')}><Phone size={14}/>{phone}</a>}
  {address&&<a href={'mailto:'+address}><Mail size={14}/>{address}</a>}
  {location&&<span><MapPin size={14}/>{location}</span>}
  {!!socials.length&&<nav aria-label="Foundation social media">{socials.map(({name,url})=><a href={url} key={name}>{name}</a>)}</nav>}
 </div></aside>;
}
