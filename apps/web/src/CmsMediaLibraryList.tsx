import {useEffect,useRef,useState} from "react";
import {FileImage,FileText,MoreHorizontal} from "lucide-react";

type MediaRow=Record<string,unknown>;

export function readableMediaName(value:unknown){
  if(typeof value!=="string"||!value.trim())return "Untitled file";
  try{return decodeURIComponent(value);}
  catch{return value.replace(/%20/gi," ");}
}

function mediaSize(value:unknown){
  const size=Number(value);
  if(!Number.isFinite(size)||size<0)return "";
  if(size===0)return "0 KB";
  if(size<1024)return "<1 KB";
  const megabytes=size>=1024**2;
  const number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(size/(megabytes?1024**2:1024));
  return number+(megabytes?" MB":" KB");
}

function MediaThumbnail({endpoint,token,file}:{endpoint:string;token:string;file:MediaRow}){
  const anchor=useRef<HTMLDivElement>(null);
  const [nearViewport,setNearViewport]=useState(false);
  const [url,setUrl]=useState("");
  const image=String(file.mime_type).startsWith("image/");
  const id=String(file.id);
  useEffect(()=>{
    const node=anchor.current;
    if(!image||!node)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){setNearViewport(true);observer.disconnect();}
    },{rootMargin:"120px"});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[image]);
  useEffect(()=>{
    if(!nearViewport||!image)return;
    const controller=new AbortController();
    let objectUrl="";
    fetch(endpoint+"/"+encodeURIComponent(id)+"/file",{headers:{Authorization:"Bearer "+token},signal:controller.signal})
      .then(response=>response.ok?response.blob():null)
      .then(blob=>{
        if(blob?.type.startsWith("image/")&&!controller.signal.aborted){
          objectUrl=URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      }).catch(()=>{});
    return ()=>{
      controller.abort();
      if(objectUrl)URL.revokeObjectURL(objectUrl);
    };
  },[nearViewport,image,id,endpoint,token]);
  return <div className="cms-library-thumbnail" ref={anchor}>
    {url?<img src={url} alt={typeof file.alt_text==="string"?file.alt_text:""}/>:image?<FileImage aria-hidden="true"/>:<FileText aria-hidden="true"/>}
  </div>;
}

export function CmsMediaLibraryList({files,endpoint,token,onPreview,onDownload,onEdit}:{
  files:MediaRow[];endpoint:string;token:string;onPreview:(file:MediaRow)=>void;onDownload:(file:MediaRow)=>void;onEdit:(file:MediaRow)=>void;
}){
  if(!files.length)return <p className="empty-state">No media matches the current filters.</p>;
  return <ul className="cms-library-list" aria-label="Media library files">
    {files.map(file=>{
      const filename=readableMediaName(file.original_name);
      const title=file.title?readableMediaName(file.title):filename;
      const published=Number(file.published_references??0);
      const mime=String(file.mime_type);
      const type=mime==="application/pdf"?"PDF":mime.startsWith("image/")?mime.slice(6).toUpperCase():"File";
      const size=mediaSize(file.file_size);
      return <li key={String(file.id)} className="cms-library-item">
        <MediaThumbnail endpoint={endpoint} token={token} file={file}/>
        <div className="cms-library-copy">
          <strong>{title}</strong>
          {title!==filename&&<span>{filename}</span>}
          <span>{[type,size].filter(Boolean).join(" · ")}</span>
          <span>{file.archived_at?"Archived":published>0?"Used in published content":file.visibility==="PRIVATE"?"Private only":"Unpublished media"}</span>
        </div>
        <details className="cms-library-menu">
          <summary aria-label={`Actions for ${title}`}><MoreHorizontal aria-hidden="true" size={20}/></summary>
          <div className="cms-library-menu-actions" onClick={event=>event.currentTarget.closest("details")?.removeAttribute("open")}>
            <button type="button" onClick={()=>onPreview(file)}>Preview {type==="PDF"?"PDF":"image"}</button>
            <button type="button" onClick={()=>onDownload(file)}>Download</button>
            {!file.archived_at&&<button type="button" onClick={()=>onEdit(file)}>Edit media details</button>}
          </div>
        </details>
      </li>;
    })}
  </ul>;
}
