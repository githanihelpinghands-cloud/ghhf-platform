import {useEffect,useState} from "react";
import {readableMediaName} from "./CmsMediaLibraryList";

export const imageSections=new Set(["news","president","objectives","work","about","company","mission","projects","solutions","management","team","achievements","events","testimonials","beti-yojana","shaadi-yojana","campaigns","impact","transparency","contact","hero"]);
type Media=Record<string,unknown>;
function eligible(file:Media){
  return !!file.id && !file.archived_at && ["PUBLIC_ELIGIBLE","INHERIT"].includes(String(file.visibility))
    && ["image/jpeg","image/png","image/webp"].includes(String(file.mime_type));
}
type Props={
  base:string;token:string;rows:Media[];value:string;alt:string;busy:boolean;
  choose:(id:string)=>void; update:(rows:Media[])=>void;pending:(busy:boolean)=>void;
};
export function PublicImagePicker({base,token,rows,value,alt,busy,choose,update,pending}:Props){
  const [error,setError]=useState("");

  const options=rows.filter(eligible);
  const selected=options.find(row=>String(row.id)===value);
  const selectedId=selected?value:"";
  const preview=usePublicPreview(base,token,selectedId,setError);
  async function upload(file:File){
    pending(true);setError("");
    try{
      const headers={Authorization:"Bearer "+token};
      const r=await fetch(base+"/cms/media",{method:"POST",headers:{...headers,"Content-Type":file.type,"X-File-Name":encodeURIComponent(file.name)},body:file});
      if(!r.ok)throw Error("Upload failed ("+r.status+"). Check the image format and size.");
      const saved=await r.json();
      const list=await fetch(base+"/cms/media",{headers,cache:"no-store"});
      if(!list.ok)throw Error("Upload completed. Unable to refresh Media Library.");
      const files:Media[]=(await list.json()).rows;
      update(files);
      if(!files.some(f=>f.id===saved.id&&eligible(f)))throw Error("Image not selected. Check public eligibility in Media Library.");
      choose(saved.id);
    }catch(e){setError(e instanceof Error?e.message:"Unable to select upload.");}
    finally{pending(false);}
  }
  return <div style={{gridColumn:"1 / -1",minWidth:0,display:"grid",gap:10,paddingBlock:10}}>
    <label>Public image
      <select aria-label="Public image" disabled={busy} value={selectedId} style={{maxWidth:"100%"}}
        onChange={e=>{setError("");choose(e.target.value);}}>
        <option value="">No image</option>
        {options.map(f=><option value={String(f.id)} key={String(f.id)}>{readableMediaName(f.title||f.original_name)}</option>)}
      </select>
    </label>
    {!options.length&&<small>No eligible images loaded. Upload an image or check Media Library.</small>}
    {value&&!selected&&<small role="status">Current reference unavailable in this list. Replace it or remove it.</small>}
    {preview&&preview.id===selectedId&&<img data-public-preview="" src={preview.url} alt={alt||"Selected public image"} style={{display:"block",maxWidth:"100%",maxHeight:155,objectFit:"contain"}}/>}
    {value&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setError("");choose("");}}>Remove public image</button>}
    <label>Upload a public image
      <input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" style={{maxWidth:"100%"}} onChange={e=>{
        const file=e.target.files?.[0];e.target.value="";if(file)void upload(file);
      }}/>
    </label>
    <small>Only eligible images are selected. Uploading does not publish the draft.</small>
    {error&&<span role="alert">{error}</span>}
  </div>;
}

function usePublicPreview(base:string,token:string,selectedId:string,setError:(message:string)=>void){
  const [preview,setPreview]=useState<{id:string;url:string}>();
  useEffect(()=>{
    setPreview(undefined);setError("");if(!selectedId)return;
    let active=true,url="";
    const ctl=new AbortController();
    fetch(base+"/cms/media/"+encodeURIComponent(selectedId)+"/file",{headers:{Authorization:"Bearer "+token},signal:ctl.signal})
      .then(async r=>{
        if(!r.ok)throw Error();
        const blob=await r.blob();
        if(!active)return;
        url=URL.createObjectURL(blob);
        setPreview({id:selectedId,url});
      }).catch(()=>{if(active)setError("Preview unavailable. Please recheck Media Library.");});
    return ()=>{active=false;ctl.abort();if(url)URL.revokeObjectURL(url);};
  },[base,token,selectedId]);

 return preview;
}

export function DraftPublicPreview({base,token,value,alt}:Pick<Props,"base"|"token"|"value"|"alt">){
 const [show,setShow]=useState(false);
 const [error,setError]=useState("");
 const preview=usePublicPreview(base,token,show?value:"",setError);
 if(!value)return null;
 return <>
  <button type="button" className="secondary" onClick={()=>setShow(true)}>Preview selected public image</button>
  {preview?.id===value&&<img data-draft-public="" src={preview.url} alt={alt||"Selected CMS image"} style={{maxWidth:"100%",maxHeight:"35vh"}}/>}
  {error&&<span role="alert">{error}</span>}
 </>;
}
