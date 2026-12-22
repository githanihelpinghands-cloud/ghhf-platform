'use client';

import {useState} from 'react';

export function RecordThumbnail({src,alt}:{src:string;alt:string}){
 const [failed,setFailed]=useState(false);
 // Public media can be withdrawn while the list response is still cached.
 if(failed)return null;
 return <img className="record-thumbnail" src={src} alt={alt} loading="lazy"
   decoding="async" onError={()=>setFailed(true)}/>;
}
