'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import './registration.css';

const endpoint='/api/public/registrations/';
type Field=[name:string,en:string,hi:string,kind?:string,max?:number,min?:number];
const person:Field[]=[
 ['full_name','Full name','पूरा नाम','text',150,2],['father_name','Father’s name','पिता का नाम','text',150,2],
 ['mother_name','Mother’s name','माता का नाम','text',150,2],['spouse_name','Spouse’s name (optional)','जीवनसाथी का नाम (वैकल्पिक)','optional',150],
 ['date_of_birth','Date of birth','जन्म तिथि','date'],['gender','Gender','लिंग','gender']
];
const address:Field[]=[
 ['mobile_number','Mobile number','मोबाइल नंबर','tel'],['email','Email','ईमेल','email',254],
 ['residential_address','Residential address','आवासीय पता','textarea',500,5],['village_or_locality','Village or locality','गाँव या इलाका','text',150,2],
 ['city','City','शहर','text',120,2],['district','District','ज़िला','text',120,2],
 ['state','State','राज्य','text',120,2],['pin_code','PIN code','पिन कोड','pin']
];
const work:Field[]=[
 ['preferred_working_district','Preferred working district','पसंदीदा कार्य ज़िला','text',120,2],
 ['preferred_working_area','Preferred working area','पसंदीदा कार्य क्षेत्र','text',150,2],
 ['educational_qualification','Education (optional)','शिक्षा (वैकल्पिक)','optional',150],
 ['current_occupation','Occupation (optional)','व्यवसाय (वैकल्पिक)','optional',150],
 ['relevant_experience','Experience (optional)','अनुभव (वैकल्पिक)','optional',500],
 ['reason_for_joining','Why you want to join (optional)','जुड़ने का कारण (वैकल्पिक)','optional',1500]
];
const categories=[['PHOTOGRAPH','Applicant photograph','आवेदक का फ़ोटो'],['IDENTITY_PROOF','Identity proof','पहचान प्रमाण'],['PAN_CARD','PAN card (optional)','पैन कार्ड (वैकल्पिक)']] as const;
const identityTypes=[['AADHAAR_CARD','Aadhaar','आधार'],['VOTER_ID','Voter ID','मतदाता पहचान पत्र'],['PASSPORT','Passport','पासपोर्ट'],['DRIVING_LICENCE','Driving licence','ड्राइविंग लाइसेंस']] as const;
type Tracking={application_ref:string;application_type:string;status:string;correction_reason?:string;rejection_reason?:string;correction_token?:string;correction_draft?:Record<string,string>;documents?:{document_type:string;status:string;review_reason?:string}[]};

async function post(path:string,body:FormData|object){
 const response=await fetch(endpoint+path,{method:'POST',...(body instanceof FormData?{body}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),cache:'no-store'});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.message||'Registration service is temporarily unavailable.');
 return data;
}
export function RegistrationForm({agent,hindi}:{agent:boolean;hindi:boolean}){
 const pick=(en:string,hi:string)=>hindi?hi:en;
 const type=agent?'AGENT':'MEMBERSHIP';
 const title=agent?pick('Agent Registration','एजेंट पंजीकरण'):pick('Membership Registration','सदस्यता पंजीकरण');
 const [fields,setFields]=useState<Record<string,string>>({identity_document_type:'AADHAAR_CARD'});
 const [files,setFiles]=useState<Record<string,File>>({});
 const [photo,setPhoto]=useState('');
 const [step,setStep]=useState(0);
 const [consent,setConsent]=useState({declaration:false,privacy:false});
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState('');
 const [result,setResult]=useState<{application_ref:string;status:string}|null>(null);
 const [tracked,setTracked]=useState<Tracking|null>(null);
 const [trackingError,setTrackingError]=useState('');
 const [checking,setChecking]=useState(false);
 const [correction,setCorrection]=useState<Tracking|null>(null);
 const submitLock=useRef(false);
 const key=useRef('');
 const headings=[pick('Personal','व्यक्तिगत'),pick('Contact and address','संपर्क और पता'),...(agent?[pick('Working area','कार्य क्षेत्र')]:[]),pick('Documents','दस्तावेज़'),pick('Review and submit','समीक्षा और जमा करें')];
 const dirty=Object.keys(fields).length>1||Object.keys(files).length>0||consent.declaration||consent.privacy;
 useEffect(()=>{
  if(!dirty||result)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};
  const links=(event:MouseEvent)=>{
   if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const link=event.target instanceof Element?event.target.closest('a[href]'):null;
   if(link instanceof HTMLAnchorElement&&link.target!=='_blank'&&!link.getAttribute('href')?.startsWith('#')&&
      !window.confirm(hindi?'बदलाव छोड़ दें?':'Leave this application without saving?')){event.preventDefault();event.stopPropagation();}
  };
  window.addEventListener('beforeunload',warn);document.addEventListener('click',links,true);
  return ()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',links,true);};
 },[dirty,result,hindi]);
 useEffect(()=>{
  if(!files.PHOTOGRAPH){setPhoto('');return;}
  const url=URL.createObjectURL(files.PHOTOGRAPH);setPhoto(url);
  return ()=>URL.revokeObjectURL(url);
 },[files.PHOTOGRAPH]);
 const update=(field:string,value:string)=>setFields(current=>({...current,[field]:value}));
 const currentFields=step===0?person:step===1?address:agent&&step===2?work:null;
 const documentStep=agent?3:2;
 function textField([name,en,hi,kind,max,min]:Field){
  const shared={name,value:fields[name]||'',onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>update(name,event.target.value),required:kind!=='optional',maxLength:max,minLength:min};
  return <label key={name}>{pick(en,hi)}{kind==='gender'?<select {...shared}>
    <option value="">{pick('Select','चुनें')}</option>
    <option value="FEMALE">{pick('Female','महिला')}</option><option value="MALE">{pick('Male','पुरुष')}</option>
    <option value="OTHER">{pick('Other','अन्य')}</option><option value="PREFER_NOT_TO_SAY">{pick('Prefer not to say','बताना नहीं चाहते')}</option>
   </select>:kind==='textarea'?<textarea {...shared} rows={3}/>:<input {...shared} type={kind==='optional'||kind==='pin'?'text':kind||'text'}
    inputMode={kind==='pin'?'numeric':undefined} pattern={kind==='tel'?'(?:[+]91[ -]?)?[6-9][0-9]{9}':kind==='pin'?'[1-9][0-9]{5}':undefined}
    max={kind==='date'?new Date().toISOString().slice(0,10):undefined}/>}</label>;
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setError('');
  if(step<headings.length-1){setStep(step+1);return;}
  if(submitLock.current)return;
  if(!correction&&(!files.PHOTOGRAPH||!files.IDENTITY_PROOF)){setError(pick('Select a photograph and identity proof.','फ़ोटो और पहचान प्रमाण चुनें।'));setStep(documentStep);return;}
  submitLock.current=true;setBusy(true);
  try{
   const documents=[];
   for(const [category,file] of Object.entries(files)){
    setProgress(pick('Uploading','अपलोड हो रहा है')+' '+(documents.length+1)+' / '+Object.keys(files).length);
    const upload=new FormData();
    upload.set('application_type',type);upload.set('document_type',category);upload.set('file',file);
    if(category==='IDENTITY_PROOF')upload.set('document_subtype',fields.identity_document_type);
    const staged=await post('documents',upload);
    documents.push({staged_id:staged.id,staged_token:staged.staged_token,document_type:category,document_subtype:category==='IDENTITY_PROOF'?fields.identity_document_type:undefined});
   }
   key.current||=crypto.randomUUID();
   setProgress(pick('Submitting for review','समीक्षा के लिए जमा किया जा रहा है'));
   const saved=await post(correction?'correction':agent?'agent':'membership',{...fields,documents,
    declaration_accepted:consent.declaration,privacy_consent:consent.privacy,preferred_language:hindi?'hi':'en',idempotency_key:key.current,
    ...(correction?{application_ref:correction.application_ref,correction_token:correction.correction_token}:{})});
   setResult(saved);setFields({identity_document_type:'AADHAAR_CARD'});setFiles({});setCorrection(null);setTracked(null);
  }catch(reason){setError(reason instanceof Error?reason.message:String(reason));}
  finally{submitLock.current=false;setBusy(false);setProgress('');}
 }
 async function track(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const data=Object.fromEntries(new FormData(event.currentTarget));
  setChecking(true);setTrackingError('');setTracked(null);
  try{setTracked(await post('track',data));}
  catch(reason){setTrackingError(reason instanceof Error?reason.message:String(reason));}
  finally{setChecking(false);}
 }
 function startCorrection(){
  if(!tracked?.correction_token||!tracked.correction_draft||tracked.application_type!==type)return;
  setCorrection(tracked);setResult(null);setFields(tracked.correction_draft);setFiles({});setStep(0);
 }
 return <main id="main" className="registration-workspace">
  <div className="registration-header"><h1>{title}</h1><p>{pick('Submit your application for Foundation review.','फ़ाउंडेशन की समीक्षा के लिए आवेदन जमा करें।')}</p></div>
  <details className="registration-panel"><summary>{pick('Track an application','आवेदन की स्थिति देखें')}</summary>
   <form onSubmit={track} className="registration-grid">
    <label>{pick('Application reference','आवेदन संदर्भ')}<input name="application_ref" required maxLength={40} defaultValue={result?.application_ref}/></label>
    <label>{pick('Registered mobile number','पंजीकृत मोबाइल नंबर')}<input required name="mobile_number" type="tel"/></label>
    <label>{pick('Date of birth','जन्म तिथि')}<input required name="date_of_birth" type="date"/></label>
    <button type="submit" disabled={checking}>{checking?pick('Checking','जाँच जारी है'):pick('Check status','स्थिति जाँचें')}</button>
   </form>
   {trackingError&&<p role="alert">{trackingError}</p>}
   {tracked&&<div role="status"><strong>{tracked.status.replaceAll('_',' ')}</strong><p>{tracked.correction_reason||tracked.rejection_reason}</p>
    {tracked.documents?.map((doc,index)=><p key={index}>{doc.document_type.replaceAll('_',' ')} · {doc.status}{doc.review_reason?' · '+doc.review_reason:''}</p>)}
    {tracked.correction_token&&tracked.application_type===type&&<button type="button" onClick={startCorrection}>{pick('Correct application','आवेदन सुधारें')}</button>}
    {tracked.correction_token&&tracked.application_type!==type&&<p>{pick('Open the matching registration page to make corrections.','सुधार के लिए संबंधित पंजीकरण पृष्ठ खोलें।')}</p>}
   </div>}
  </details>
  {result?<div className="registration-panel" role="status">
   <h2>{pick('Application received','आवेदन प्राप्त हुआ')}</h2><p>{pick('Application reference','आवेदन संदर्भ')} <strong>{result.application_ref}</strong></p><p>{pick('Pending review','समीक्षा लंबित')}</p>
  </div>:<form onSubmit={submit} className="registration-panel registration-form">
   <ol className="registration-steps" aria-label={pick('Application steps','आवेदन के चरण')}>{headings.map((label,index)=><li key={label} aria-current={index===step?'step':undefined}>{index+1}. {label}</li>)}</ol>
   <h2>{headings[step]}</h2>
   {currentFields&&<div className="registration-grid">{currentFields.filter(([name])=>!correction||!['date_of_birth','gender','mobile_number','email'].includes(name)).map(textField)}</div>}
   {step===documentStep&&<div className="registration-grid">
    <label>{pick('Approved identity type','मान्य पहचान प्रकार')}<select value={fields.identity_document_type||'AADHAAR_CARD'} onChange={event=>update('identity_document_type',event.target.value)}>
     {identityTypes.map(([value,en,hi])=><option key={value} value={value}>{pick(en,hi)}</option>)}</select></label>
    {categories.map(([category,en,hi])=><label key={category}>{pick(en,hi)}
      <input type="file" accept={category==='PHOTOGRAPH'?'image/png,image/jpeg,image/webp':'image/png,image/jpeg,application/pdf'} onChange={event=>{
      const file=event.target.files?.[0];if(!file)return;
      if(file.size>5242880||file.size===0){setError(pick('Documents must be between 1 byte and 5 MB.','दस्तावेज़ 1 बाइट से 5 एमबी तक होना चाहिए।'));event.target.value='';return;}
      setFiles(current=>({...current,[category]:file}));setError('');
     }}/>
     {files[category]&&<span>{files[category].name} <button type="button" onClick={()=>setFiles(current=>{const next={...current};delete next[category];return next;})}>{pick('Remove','हटाएँ')}</button></span>}
     {category==='PHOTOGRAPH'&&photo&&<img className="registration-photo" src={photo} alt={pick('Selected applicant photograph','चुना गया आवेदक फ़ोटो')}/>}
    </label>)}
   </div>}
   {step===headings.length-1&&<>
    <dl className="registration-summary">{[...person,...address,...(agent?work:[])].filter(([key])=>fields[key]).map(([key,en,hi])=><div key={key}><dt>{pick(en,hi)}</dt><dd>{fields[key]}</dd></div>)}</dl>
    <p>{pick('Registration information and documents are used by authorized Foundation staff to review your application. Keep the reference private.','आपके आवेदन की समीक्षा के लिए अधिकृत फ़ाउंडेशन कर्मचारी जानकारी और दस्तावेज़ का उपयोग करते हैं। संदर्भ निजी रखें।')}</p>
    <label className="registration-check"><input type="checkbox" required checked={consent.declaration} onChange={e=>setConsent({...consent,declaration:e.target.checked})}/>{pick('I declare that the information I provided is accurate.','मैं घोषणा करता/करती हूँ कि दी गई जानकारी सही है।')}</label>
    <label className="registration-check"><input type="checkbox" required checked={consent.privacy} onChange={e=>setConsent({...consent,privacy:e.target.checked})}/>{pick('I consent to the Foundation reviewing the submitted information and documents.','मैं फ़ाउंडेशन को जमा जानकारी और दस्तावेज़ की समीक्षा की सहमति देता/देती हूँ।')}</label>
   </>}
   {error&&<p className="registration-error" role="alert">{error}</p>}
   {progress&&<p role="status">{progress}</p>}
   <footer className="registration-actions">
    {step>0&&<button type="button" disabled={busy} onClick={()=>{setStep(step-1);setError('');}}>{pick('Previous','पिछला')}</button>}
    <button type="submit" disabled={busy}>{step<headings.length-1?pick('Continue','आगे बढ़ें'):busy?pick('Submitting…','जमा हो रहा है…'):pick('Submit application','आवेदन जमा करें')}</button>
   </footer>
  </form>}
 </main>;
}
