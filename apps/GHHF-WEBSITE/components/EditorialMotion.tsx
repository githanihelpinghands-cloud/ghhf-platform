'use client';

import {useEffect} from 'react';

export function EditorialMotion(){
 useEffect(()=>{
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  if(preference.matches)return;
  const active=new Set<Animation>();
  function enter(element:Element,distance:number,delay=0){
   const animation=element.animate(
    [{transform:'translateY('+distance+'px)'},{transform:'translateY(0)'}],
    {duration:560,delay,easing:'cubic-bezier(.2,.7,.25,1)'},
   );
   active.add(animation);
   animation.onfinish=()=>active.delete(animation);
   animation.oncancel=()=>active.delete(animation);
  }
  document.querySelectorAll('.photo-hero .hero-copy > *').forEach((child,index)=>enter(child,14,index*65));
  const observer=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries){
    if(!isIntersecting)continue;
    observer.unobserve(target);
    if(!preference.matches)enter(target,12);
   }
  },{threshold:.12});
  const nodes=document.querySelectorAll('.editorial [data-reveal]');
  nodes.forEach(node=>observer.observe(node));
  function update(){
   if(preference.matches){
    observer.disconnect();
    for(const animation of active)animation.cancel();
   }else nodes.forEach(node=>observer.observe(node));
  }
  preference.addEventListener('change',update);
  return ()=>{preference.removeEventListener('change',update);observer.disconnect();for(const animation of active)animation.cancel();};
 },[]);
 return null;
}
