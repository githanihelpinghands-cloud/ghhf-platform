'use client';

import {useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, Pause, Play} from 'lucide-react';
import {HopeGalleryFrame, HopeCertificateFrame} from './HopeGalleryFrame';
import type {ShowcaseItem} from './HorizontalShowcase';
import './royal.css';

const period = 5000;
const wrap = (n:number, count:number) => ((n % count) + count) % count;

export function RoyalCoverflow({items,kind,open,preview}:{
  items:ShowcaseItem[];
  kind:'gallery'|'certifications';
  open:(index:number)=>void;
  preview:boolean;
}) {
  const count = items.length;
  // Keep an unbounded position so the last-to-first transition also advances one slot.
  const [position,setPosition] = useState(0);
  const [paused,setPaused] = useState(false);
  const [hover,setHover] = useState(false);
  const [reduced,setReduced] = useState(true);
  const [hidden,setHidden] = useState(false);
  const drag = useRef<number|null>(null);
  const moved = useRef(false);
  const index = wrap(position,count);
  const running = count>1 && !reduced && !paused && !hover && !hidden && !preview;
  useEffect(()=>{
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = ()=>{setReduced(query.matches);setHidden(document.hidden)};
    sync();
    query.addEventListener('change',sync);
    document.addEventListener('visibilitychange',sync);
    return ()=>{query.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)};
  },[]);
  useEffect(()=>{
    if (!running) return;
    const timer = window.setTimeout(()=>setPosition(p=>p+1),period);
    return ()=>clearTimeout(timer);
  },[running,position]);
  function jump(delta:number){
    setPaused(true);
    setPosition(p=>p+delta);
  }
  return <div className="royal" role="region" aria-roledescription="carousel" aria-label={kind}
    onKeyDown={e=>{
      if(count<2)return;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();jump(e.key==='ArrowLeft'?-1:1);
      }
    }} onFocus={e=>{if(e.target.matches(':focus-visible'))setPaused(true)}}>
    <div className="royal-stage" data-index={index}
      onPointerEnter={e=>{if(e.pointerType==='mouse')setHover(true)}}
      onPointerLeave={()=>setHover(false)}
      onPointerDown={e=>{
        moved.current=false;
        if(count>1 && e.isPrimary && e.button===0){drag.current=e.clientX;setPaused(true)}
      }}
      onPointerMove={e=>{
        if(drag.current!==null && Math.abs(e.clientX-drag.current)>10){
          moved.current=true;e.currentTarget.setPointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={()=>{drag.current=null}}
      onPointerUp={e=>{
        if(drag.current!==null && Math.abs(e.clientX-drag.current)>32)jump(e.clientX<drag.current?1:-1);
        drag.current=null;
      }}
      onClickCapture={e=>{if(moved.current){e.stopPropagation();moved.current=false}}}>
      {(count===1?[0]:[-2,-1,0,1,2]).map(offset=>{
        const slot=position+offset;
        const entry=items[wrap(slot,count)];
        const Frame=kind==='gallery'?HopeGalleryFrame:HopeCertificateFrame;
        return <div key={slot} className="royal-slide" data-slot={offset} aria-hidden={offset!==0}
          onClick={()=>{if(Math.abs(offset)===1)jump(offset)}}>
          <div inert={offset!==0}>
            <Frame {...entry} src={entry.image??''} alt={entry.alt??''} onOpen={()=>{setPaused(true);open(index)}}/>
          </div>
        </div>
      })}
    </div>
    {count>1 && <div className="royal-controls">
      <button aria-label={'Previous '+kind} onClick={()=>jump(-1)}><ChevronLeft/></button>
      <div className="royal-pages">
        <div className="royal-dots">{items.map((item,i)=>Math.abs(i-index)<=3 &&
          <button key={item.id} aria-label={'Show '+item.title} aria-current={index===i}
            onClick={()=>jump(i-index)}/>)}</div>
        <div className="royal-track">{running && <span key={position} style={{animationDuration:period+'ms'}}/>}</div>
      </div>
      <button aria-label={'Next '+kind} onClick={()=>jump(1)}><ChevronRight/></button>
      {!reduced && <button aria-label={(paused?'Play ':'Pause ')+kind} onClick={()=>setPaused(p=>!p)}>
        {paused?<Play/>:<Pause/>}
      </button>}
    </div>}
  </div>
}
