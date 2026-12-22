'use client';

import {useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,X} from 'lucide-react';

type Photo={src:string;alt:string;caption:string};

export function PublicPhotoViewer({photos,kind}:{photos:Photo[];kind:'gallery'|'certificates'}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [current,setCurrent]=useState(0);
 const item=photos[current];
 function open(index:number){setCurrent(index);dialog.current?.showModal();}
 function move(offset:number){setCurrent(index=>(index+offset+photos.length)%photos.length);}
 return <>
  <div className={kind==='gallery'?'r5-mosaic':'r5-certificate-photos'}>
   {photos.map((photo,index)=><button key={photo.src} type="button" onClick={()=>open(index)} aria-label={'Open '+photo.caption}>
    <img src={photo.src} alt={photo.alt} loading="lazy"/><span>{photo.caption}</span>
   </button>)}
  </div>
  <dialog ref={dialog} className="r5-photo-dialog" aria-labelledby={kind+'-photo-title'} onKeyDown={event=>{
   if(event.key==='ArrowLeft'){event.preventDefault();move(-1);}
   if(event.key==='ArrowRight'){event.preventDefault();move(1);}
  }} onClick={event=>{if(event.target===event.currentTarget)dialog.current?.close();}}>
   <div>
    <button className="r5-close" type="button" autoFocus aria-label="Close image" onClick={()=>dialog.current?.close()}><X size={22}/></button>
    <h3 id={kind+'-photo-title'}>{item.caption}</h3>
    <img src={item.src} alt={item.alt} loading="lazy"/>
    {photos.length>1&&<div className="r5-photo-controls">
     <button type="button" onClick={()=>move(-1)} aria-label="Previous image"><ChevronLeft size={21}/></button>
     <span aria-live="polite">{current+1} of {photos.length}</span>
     <button type="button" onClick={()=>move(1)} aria-label="Next image"><ChevronRight size={21}/></button>
    </div>}
   </div>
  </dialog>
 </>;
}
