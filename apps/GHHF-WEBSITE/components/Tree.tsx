'use client';
import {useEffect,useRef,useState} from 'react';

export function Tree(){
 const host=useRef<HTMLDivElement>(null);
 const [paused,setPaused]=useState(false);
 const pausedRef=useRef(false);
 useEffect(()=>{
   const element=host.current;
   const media=matchMedia('(prefers-reduced-motion: reduce)');
   if(!element||media.matches)return;
   let dispose:undefined|(()=>void), cancelled=false;
   const observer=new IntersectionObserver(entries=>{
     if(!entries[0]?.isIntersecting)return;
     observer.disconnect();
     void import('./tree-scene').then(({mountTree})=>{
       if(!cancelled)dispose=mountTree(element,()=>pausedRef.current||media.matches);
     }).catch(()=>{});
   },{rootMargin:'140px'});
   observer.observe(element);
   return ()=>{cancelled=true;observer.disconnect();dispose?.();};
 },[]);
 return <div className="tree"><div className="tree-fallback" aria-hidden/><div className="tree-canvas" ref={host} aria-hidden/>
   <button className="motion" aria-pressed={paused} onClick={()=>{pausedRef.current=!paused;setPaused(!paused);}}>{paused?'Resume animation':'Pause animation'}</button>
 </div>;
}
