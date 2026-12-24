import {useEffect,useState} from "react";
import {Link,useParams} from "react-router-dom";

const base=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/admin/profiles/";
type Row=Record<string,any>;

function label(key:string){return key.replaceAll("_"," ").replace(/^./,letter=>letter.toUpperCase());}
function value(key:string,item:unknown){
  if(item==null||item==="")return "Unavailable";
  if(typeof item==="boolean")return item?"Active":"Inactive";
  if(key.endsWith("_at")||key.endsWith("_date"))return new Date(String(item)).toLocaleString("en-IN");
  if(key.endsWith("_id"))return String(item);
  return String(item);
}

export default function AgentManagementProfile({token}:{token:string}){
  const {id}=useParams();
  const [profile,setProfile]=useState<Row|null>(null);
  const [photo,setPhoto]=useState("");
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    let preview="";
    setProfile(null);setPhoto("");setError("");
    void (async()=>{
      const options={headers:{Authorization:"Bearer "+token},signal:controller.signal};
      const response=await fetch(base+id,options);
      if(!response.ok)throw new Error("Agent profile unavailable");
      const data=await response.json();
      if(controller.signal.aborted)return;
      setProfile(data);
      if(data.photo_available){
        const image=await fetch(base+id+"/photo",options);
        if(image.ok){
          const blob=await image.blob();
          if(!controller.signal.aborted){preview=URL.createObjectURL(blob);setPhoto(preview);}
        }
      }
    })().catch(reason=>{if(!controller.signal.aborted)setError(reason.message);});
    return ()=>{controller.abort();if(preview)URL.revokeObjectURL(preview);};
  },[id,token,revision]);

  const isAgent=profile?.role_code==="AGENT"||profile?.role_code==="SUB_AGENT";
  const agentFields=isAgent?[
    ["Agent ID","agent_number"],
    ["Full name","full_name"],
    ["Email","email"],
    ["Mobile","phone"],
    ["Agent level","agent_level"],
    ["Area","area"],
    ["Status","active"],
    ["KYC status","kyc_status"],
    ["Joined","created_at"],
    ["Address","address"],
    ["Parent agent","parent_id"],
  ]:[];

  return <section className="panel">
    <header className="panel-header">
      <div>
        <h2>{profile?.full_name||"Agent profile"}</h2>
        <p>{profile?.role_code||"Loading"}</p>
      </div>
      <div className="m05-actions">
        <Link className="secondary" to="/admin/agent-management">Back to Agent Management</Link>
      </div>
    </header>
    {error&&<p role="alert">{error}</p>}
    {profile&&<>
      <div className="broadcast-tools">
        {photo?<img src={photo} alt={profile.full_name+" verified photograph"} style={{width:128,height:128,objectFit:"cover"}}/>:
          <p>No verified profile photograph on record.</p>}
        <dl className="admin-profile-details">
          {agentFields.map(([labelName,key])=>(
            <div key={key}><dt>{labelName}</dt><dd>{value(key,profile[key])}</dd></div>
          ))}
          {isAgent&&<div><dt>Parent agent</dt><dd>
            <Link className="secondary" to={"/admin/profile/"+encodeURIComponent(profile.parent_id)}>{profile.parent_name||"Unavailable"}</Link>
            {profile.parent_phone?" · "+profile.parent_phone:""}
          </dd></div>}
        </dl>
      </div>
      <button type="button" className="secondary" disabled={!profile.id} onClick={()=>setRevision(v=>v+1)}>Refresh</button>
      {profile.role_code==="SUB_AGENT"&&<p>Sub-agent records display the parent agent hierarchy via the profile link above.</p>}
    </>}
  </section>;
}
