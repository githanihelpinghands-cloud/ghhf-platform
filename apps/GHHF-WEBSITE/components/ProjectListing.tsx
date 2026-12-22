'use client';
import {useMemo,useState} from 'react';
import {CmsStories,Crop} from './CmsStories';
import type {PublicRecord} from '../lib/public-data';

export function ProjectListing({items}:{items:PublicRecord[]}){
 const [term,setTerm]=useState('');
 const [status,setStatus]=useState('');
 const statuses=useMemo(()=>[...new Set(items.flatMap(item=>item.status?[item.status]:[]))], [items]);
 const matches=items.filter(item=>(!status||status===item.status)&&[item.title,item.summary,item.location].some(value=>value?.toLowerCase().includes(term.trim().toLowerCase())));
 return <><div className="project-filters">
  <label>Search projects<input type="search" value={term} onChange={event=>setTerm(event.target.value)}/></label>
  {statuses.length>1&&<label>Project status<select value={status} onChange={event=>setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map(value=><option key={value}>{value}</option>)}</select></label>}
 </div>
 {matches.length?<CmsStories kind="projects" items={matches}/>:<p role="status">No published projects match your search.</p>}
 </>;
}
