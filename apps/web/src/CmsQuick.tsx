import {useEffect,useState} from "react";
import type {ReactNode} from "react";

export function MediaDrop({children,files,choose,multiple=false,pdf=false,preview=true}:{
  children:ReactNode;files:File[];choose:(files:File[])=>void;multiple?:boolean;pdf?:boolean;preview?:boolean
}){
  const [url,setUrl]=useState("");
  const [error,setError]=useState("");
  const first=files[0];
  useEffect(()=>{
    if(!first||!preview){setUrl("");return;}
    const object=URL.createObjectURL(first);
    setUrl(object);
    return ()=>URL.revokeObjectURL(object);
  },[first,preview]);
  return <div className="quick-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{
    e.preventDefault();
    const items=Array.from(e.dataTransfer.files);
    if(!items.length||(!multiple&&items.length>1)||items.some(f=>!["image/png","image/jpeg","image/webp",...(pdf?["application/pdf"]:[])].includes(f.type))){
      setError("Choose "+(multiple?"supported files":"one supported file")+" (PNG, JPEG, WebP"+(pdf?", PDF":"")+").");return;
    }
    setError("");choose(items);
  }} onChange={()=>setError("")}>
    <small>Drop here or choose {multiple?"files":"a file"}</small>{children}
    {error&&<span role="alert">{error}</span>}
    {first&&<small>{first.name}{files.length>1?" + "+(files.length-1):""}</small>}
    {url&&(first?.type==="application/pdf"?<iframe title="Local PDF preview" src={url}/>:<img src={url} alt="Local preview"/>)}
  </div>
}

export const cmsTypes:Record<string,string>={projects:"PROJECT",testimonials:"TESTIMONIAL",contact:"CONTACT",certifications:"CERTIFICATION",achievements:"ACHIEVEMENT",hero:"SLIDER"};
export const primaryFields:Record<string,string[]>={
  projects:["website_location","website_status"],campaigns:["website_progress"],
  news:["website_date","website_location"],events:["website_date","website_location"],
  achievements:["website_date"],impact:["website_metric"],navigation:["website_href","website_cta"],
  social:["website_href"],footer:["website_href"],homepage:["website_section_visibility","website_slug"],
  certifications:["website_issuer","website_public_pdf_id"],team:["website_location"],management:["website_location"]
};

