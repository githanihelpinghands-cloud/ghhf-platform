import {useEffect,useState,type FormEvent} from "react";

type MembershipRecord={activated_on:string;confirmed_at?:string;confirmed_by:string|null;created_at?:string;remarks?:string|null;application_id?:string|null;evidence_id?:string|null};
type Review={applicant:{full_name:string;registration_id:string|null;registered_at:string}|null;registration?:{membership_number:string;created_at:string};membership:MembershipRecord|null;history:MembershipRecord[];evidence?:{id:string;mime_type:string}};
type Request=(path:string,body?:unknown)=>Promise<any>;
const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master17";
const dateTime=(value?:string)=>value?new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"Unavailable";

export default function YojanaMembershipReview({token,path,request,identityPending,busy,onChange}:{token:string;path:string;request:Request;identityPending:boolean;busy:boolean;onChange:()=>void}){
  const [review,setReview]=useState<Review|null>(null);
  const [error,setError]=useState("");
  const [preview,setPreview]=useState<{url:string;mime:string}|null>(null);
  const [working,setWorking]=useState(false);
  useEffect(()=>{
    let live=true;
    request(path+"/membership-verification").then(data=>{if(live)setReview(data);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[request,path]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  async function view(applicationPath:string,evidence:string){
    setError("");
    try{
      const response=await fetch(api+applicationPath+"/documents/"+evidence,{cache:"no-store",headers:{Authorization:"Bearer "+token}});
      if(!response.ok)throw new Error("Membership evidence is unavailable.");
      const blob=await response.blob();setPreview({url:URL.createObjectURL(blob),mime:blob.type});
    }catch(reason){setError((reason as Error).message);}
  }
  async function save(event:FormEvent<HTMLFormElement>,endpoint:string){
    event.preventDefault();
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setWorking(true);setError("");
    try{
      await request(path+endpoint,{...fields,attested:fields.attested==="on"});
      onChange();
    }catch(reason){setError((reason as Error).message);}finally{setWorking(false);}
  }
  return <section className="ay-panel" aria-label="Application verification">
    <h3>Membership verification</h3>
    {error&&<p role="alert">{error}</p>}
    {review&&<>
      <dl><dt>Registration date</dt><dd>{dateTime(review.applicant?.registered_at)}</dd>
        <dt>Registered membership or portal ID</dt><dd>{review.applicant?.registration_id??"Unavailable"}</dd>
        {review.registration&&<><dt>Membership registration record</dt><dd>{review.registration.membership_number} · {dateTime(review.registration.created_at)}</dd></>}
        <dt>Verified qualifying activation</dt><dd>{review.membership?.activated_on??"Pending verification"}</dd>
        {review.membership&&<><dt>Confirmed by</dt><dd>{review.membership.confirmed_by} · {dateTime(review.membership.confirmed_at)}</dd></>}</dl>
      <h4>Membership activation history</h4>
      {review.history.length?<ul>{review.history.map((item,index)=><li key={index}>
        {item.activated_on} · {item.confirmed_by??"Former reviewer"} · {dateTime(item.created_at)}{item.remarks?" · "+item.remarks:""}
        {item.application_id&&item.evidence_id&&<button type="button" className="secondary" onClick={()=>void view("/yojana/applications/"+item.application_id,item.evidence_id!)}>View recorded evidence</button>}
      </li>)}</ul>:<p>No prior activation confirmations.</p>}
      {review.evidence?<><button type="button" className="secondary" onClick={()=>void view(path,review.evidence!.id)}>View Foundation membership evidence</button>
        <form className="ay-grid" onSubmit={event=>void save(event,"/membership-verification")}>
          <input type="hidden" name="evidence_id" value={review.evidence.id}/>
          <label>Qualifying activation date<input required type="date" name="activated_on"/></label>
          <label>Membership verification remarks<textarea required name="remark" maxLength={1000}/></label>
          <label><input required type="checkbox" name="attested"/>I checked the evidence and confirmed the genuine qualifying activation date.</label>
          <button className="primary" disabled={busy||working}>Confirm membership activation</button>
        </form></>:<p>Foundation membership evidence is missing from this application.</p>}
      {preview&&<section className="ay-panel"><button className="secondary" onClick={()=>setPreview(null)}>Close membership evidence</button>
        {preview.mime.startsWith("image/")?<img src={preview.url} alt="Private membership evidence" style={{maxWidth:"100%",maxHeight:"55vh"}}/>:
          <iframe sandbox="" src={preview.url} title="Private membership evidence" style={{width:"100%",height:"50vh"}}/>}</section>}
    </>}
    {identityPending&&<form className="ay-grid" onSubmit={event=>void save(event,"/beneficiary-verification")}>
      <h4>Attach verified beneficiary identity</h4>
      <p>Use the verified Foundation record and relationship. If the applicant has no linked record, complete beneficiary identity verification in this workspace first.</p>
      <label>Verified Foundation reference<input required name="foundation_reference" autoComplete="off"/></label>
      <label>Beneficiary verification remarks<textarea required name="remark" maxLength={1000}/></label>
      <label><input required type="checkbox" name="attested"/>I verified the beneficiary identity and relationship against Foundation records and application evidence.</label>
      <button className="primary" disabled={busy||working}>Attach verified identity</button>
    </form>}
  </section>;
}
