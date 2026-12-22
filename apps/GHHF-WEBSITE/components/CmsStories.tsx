import Link from 'next/link';
import type {PublicRecord} from '../lib/public-data';
import {editorialPaths} from '../lib/editorial';
import './stories.css';

export function Crop({item}:{item?:PublicRecord}){
 if(!item?.image)return null;
 return <img className="cms-crop" src={'/public-media/'+item.collection+'/'+item.slug}
  alt={item.imageAlt??''} style={{objectPosition:item.focal}} loading="lazy"/>;
}

function Body({text,scheme}:{text?:string;scheme:boolean}){
 if(!text)return null;
 if(!scheme)return <div className="cms-body">{text}</div>;
 const parts=text.split(/^(?:#{1,4}\s*)?(eligibility(?: criteria)?|(?:required )?documents(?: required)?|application steps|how to apply)\s*:?[ \t]*(?=\r?$|:)/gim);
 return <div className="cms-body">{parts[0]}{parts.map((part,i)=>i%2===1?
  <section key={i}><h3>{part}</h3>{parts[i+1]?.trim()}</section>:null)}</div>;
}

export function CmsStories({kind,items,preview=false}:{kind:string;items:PublicRecord[];preview?:boolean}){
 if(!items.length)return null;
 const Heading=preview?'h3':'h2';
 const scheme=kind.endsWith('-yojana');
 const intro=scheme||kind==='about'||kind==='company';
 const linked=['news','projects','events','campaigns'].includes(kind);
 return <div className={'cms-stories cms-'+kind} data-preview={preview}>
  <div className="cms-entries">{items.map(item=>{
     // A record owns its crop. Never promote an item photo to a section image.
     const href=linked?'/'+kind+'/'+item.slug:item.href&&editorialPaths.has(item.href)?item.href:kind==='work'&&preview?'/work':undefined;
     const meta=[item.date,item.location,item.status].filter(Boolean).join(' · ');
     return <div className="cms-row" key={item.slug} data-story={item.slug}>
      {item.image&&<div className="cms-pictures"><Crop item={item}/></div>}
      <div className="cms-copy"><article>
      {kind==='impact'&&item.metric!==undefined&&<strong className="cms-figure">{item.metric.toLocaleString('en-IN')}</strong>}
      {kind==='testimonials'&&<blockquote>{item.summary}</blockquote>}
      <Heading>{href?<Link prefetch={false} href={href}>{item.title}</Link>:item.title}</Heading>
      {meta&&<p className="cms-meta">{meta}</p>}
      {kind!=='testimonials'&&<p>{item.summary}</p>}
      {!preview&&!intro&&!linked&&<Body text={item.body} scheme={false}/>}
      {kind==='campaigns'&&item.progress!==undefined&&<div><progress max="100" value={item.progress} aria-label="Campaign progress"/> {item.progress}%</div>}
      {href&&(linked||item.cta)&&<Link className="text-link" href={href} prefetch={false}>{linked?({events:'View Event',campaigns:'View Campaign',news:'Read More',projects:'View details'} as Record<string,string>)[kind]:item.cta} →</Link>}
     </article></div>
    {!preview&&intro&&<Body text={item.body} scheme={scheme}/>}
   </div>;
  })}</div>
 </div>;
}
