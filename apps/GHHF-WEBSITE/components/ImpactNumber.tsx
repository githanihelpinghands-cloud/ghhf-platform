'use client';

import {useEffect,useRef,useState} from 'react';

export function ImpactNumber({value}:{value:number}){
 const ref=useRef<HTMLSpanElement>(null);
 const [display,setDisplay]=useState(value);
 useEffect(()=>{
  const element=ref.current;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  if(!element||motion.matches)return;
  let frame=0;
  const observer=new IntersectionObserver(([entry])=>{
   if(!entry.isIntersecting)return;
   observer.disconnect();
   const start=performance.now();
   function tick(now:number){
    const ratio=Math.min((now-start)/650,1);
    setDisplay(motion.matches?value:Math.round(value*(1-(1-ratio)**3)));
    if(ratio<1&&!motion.matches)frame=requestAnimationFrame(tick);
   }
   frame=requestAnimationFrame(tick);
  });
  observer.observe(element);
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);};
 },[value]);
 return <span ref={ref} aria-label={value.toLocaleString('en-IN')}>
  <span aria-hidden="true">{display.toLocaleString('en-IN')}</span>
 </span>;
}
