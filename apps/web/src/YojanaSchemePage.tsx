import {useEffect,useState} from "react";
import YojanaBusinessApplications from "./YojanaBusinessApplications";
import YojanaApplicationForm from "./YojanaApplicationForm";
import "./adminYojana.css";
import "./yojanaSchemePage.css";

const api=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001")+"/api/master17";
const schemes={
  BETI_PADHAO:{title:"Beti Padhao Yojana",description:"Education and empowerment support for eligible daughters of registered Foundation users.",period:6,
    eligibility:"Beneficiary aged 3 through 12 on the application date.",initial:["Beneficiary Aadhaar","Parent Aadhaar","Foundation membership ID","Birth certificate","Beneficiary photograph","Bank account details"],post:[]},
  SHAADI:{title:"Shaadi Yojana",description:"Marriage assistance for eligible daughters of registered Foundation users.",period:9,
    eligibility:"Apply before marriage. The bride and groom must meet the applicable legal marriage ages.",initial:["Bride Aadhaar","Groom Aadhaar","Parent Aadhaar","Foundation membership ID","Bride age proof","Groom age proof","Marriage invitation","Income certificate","Bank account details"],post:["Marriage certificate","Marriage photograph"]}
};
type Scheme={id:string;description:string;status:string;availability:string;starts_on:string|null;ends_on:string|null;applications_open:boolean;benefit_amount:string|null;instructions:string|null};
export default function YojanaSchemePage({token,scheme}:{token:string;scheme:keyof typeof schemes}){
  const definition=schemes[scheme];
  const [data,setData]=useState<Scheme|null>(null);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState("");
  const [showApplication,setShowApplication]=useState(false);
  const [applicationsRevision,setApplicationsRevision]=useState(0);
  const [submitted,setSubmitted]=useState(false);
  useEffect(()=>{
    let active=true;setLoaded(false);setError("");setData(null);setShowApplication(false);setSubmitted(false);
    let refresh=0;
    function load(){const attempt=++refresh;fetch(api+"/yojana/schemes/"+scheme+"/public-details",{cache:"no-store",headers:{Authorization:"Bearer "+token}}).then(async res=>{
      if(!res.ok)throw new Error("Scheme availability could not be loaded.");
      return res.json();
    }).then(result=>{if(active&&attempt===refresh){setData(result.scheme);setError("");}}).catch(e=>{if(active&&attempt===refresh)setError(e.message);}).finally(()=>{if(active&&attempt===refresh)setLoaded(true);});}
    const onStorage=(event:StorageEvent)=>{if(event.key==="yojana-configuration-update")load();};
    load();const timer=window.setInterval(load,5000);window.addEventListener("focus",load);
    window.addEventListener("storage",onStorage);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",load);window.removeEventListener("storage",onStorage);};
  },[token,scheme]);
  return <div className={"admin-yojana-r7 yojana-public "+(scheme==="SHAADI"?"yojana-shaadi":"yojana-beti")}>
    <section className="yojana-hero"><div className="yojana-photo" role="img" aria-label={scheme==="SHAADI"?"Indian wedding ceremony":"Student studying in a classroom"}/>
      <div className="yojana-hero-copy"><p className="yojana-foundation">Githanii Helping Hands Foundation</p><h2>{definition.title}</h2>
        <p>{data?.description||definition.description}</p>
        <dl><div><dt>Membership waiting period</dt><dd>{definition.period} calendar months</dd></div><div><dt>Benefit frequency</dt><dd>Once per eligible beneficiary</dd></div>
          <div><dt>Benefit amount</dt><dd>{data?.benefit_amount?Number(data.benefit_amount).toLocaleString("en-IN",{style:"currency",currency:"INR"}):"To be announced"}</dd></div></dl>
        <p role="status">{!loaded?"Checking availability…":error||(data?.applications_open?"Applications are open for eligible applicants.":!data?"This scheme has no saved configuration.":data.availability==="SCHEDULED"?"Applications open on "+data.starts_on+".":"Applications are closed.")}</p>
        <div className="ay-actions"><button className="secondary" onClick={()=>document.getElementById("yojana-scheme-details")?.scrollIntoView({block:"start"})}>View details</button>
          <button className="primary" disabled={!!error||!data?.applications_open} onClick={()=>{setSubmitted(false);setShowApplication(true);}}>Apply now</button></div>
      </div></section>
    <div id="yojana-scheme-details" className="ay-grid">
      <section className="ay-panel"><h3>Eligibility and instructions</h3><p>{definition.eligibility}</p><p>Eligible daughters of registered Foundation users must have a verified Foundation beneficiary reference and must satisfy the waiting period from verified membership activation.</p>
        <p>{data?.instructions||"Confirm your beneficiary reference and collect the documents below before starting an application."}</p></section>
      <section className="ay-panel"><h3>Required at submission</h3><ul>{definition.initial.map(item=><li key={item}>{item}</li>)}</ul>
        {!!definition.post.length&&<><h3>Required after marriage</h3><ul>{definition.post.map(item=><li key={item}>{item}</li>)}</ul></>}</section>
    </div>
    {submitted&&<p className="ay-panel" role="status">Application submitted. Track its status in My Yojana Applications.</p>}
    {data?.id&&<YojanaBusinessApplications key={data.id+applicationsRevision} token={token} scheme={data.id} profile/>}
    {data?.id&&showApplication&&<YojanaApplicationForm token={token} scheme={scheme} schemeId={data.id} title={definition.title}
      open={!error&&data.applications_open} onClose={()=>{setShowApplication(false);setApplicationsRevision(value=>value+1);}}
      onSubmitted={()=>{setSubmitted(true);setShowApplication(false);setApplicationsRevision(value=>value+1);}}/>}
  </div>;
}
