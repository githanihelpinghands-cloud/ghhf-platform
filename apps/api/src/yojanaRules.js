export const yojanaRoles=["ADMIN","SUB_ADMIN","AGENT","SUB_AGENT","EMPLOYEE","MEMBER"];
const initialBeti=["beneficiary_aadhaar","parent_aadhaar","membership_id","birth_certificate","beneficiary_photo","bank_details"];
const initialShaadi=["bride_aadhaar","groom_aadhaar","parent_aadhaar","membership_id","bride_age_proof","groom_age_proof","invitation","income_certificate","bank_details"];
export const yojanaRules={
  BETI_PADHAO:{months:6,initial:initialBeti,post:[]},
  SHAADI:{months:9,initial:initialShaadi,post:["marriage_certificate","marriage_photo"]}
};
export const confirmedRule=key=>Object.hasOwn(yojanaRules,key)?yojanaRules[key]:null;
export function calendarMonths(date,months) {
  const [year,month,day]=date.split("-").map(Number);
  const target=new Date(Date.UTC(year,month-1+months,1));
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(day,last));
  return target.toISOString().slice(0,10);
}
export function eligibleOn(key,{activation,birth,groomBirth,marriage,today}) {
  const rule=confirmedRule(key);
  if(!rule||!activation)return "Qualifying membership activation is configuration-required";
  if(calendarMonths(activation,rule.months)>today)return "The qualifying membership waiting period is incomplete";
  if(key==="BETI_PADHAO"&&(calendarMonths(birth,36)>today||calendarMonths(birth,156)<=today))return "Beneficiary must be aged 3 through 12 on submission";
  if(key==="SHAADI"&&(!marriage||marriage<=today))return "Initial submission must precede the planned marriage";
  if(key==="SHAADI"&&!marriageAgeEligible(birth,groomBirth,marriage))return "The planned marriage must meet Indian marriage-age requirements";
  return null;
}
export function marriageAgeEligible(bride,groom,date) {
  return Boolean(bride&&groom&&date&&calendarMonths(bride,216)<=date&&calendarMonths(groom,252)<=date);
}
export function canSubmit(role,actor,applicant,network,assisted) {
  if(role==="ADMIN")return true;
  if(role==="MEMBER")return actor===applicant.id;
  if(role==="AGENT")return (applicant.role_code==="AGENT"&&actor===applicant.id)||(applicant.role_code==="MEMBER"&&(network.registrar===actor||network.parent===actor));
  if(role==="SUB_AGENT")return (applicant.role_code==="SUB_AGENT"&&actor===applicant.id)||(applicant.role_code==="MEMBER"&&network.registrar===actor);
  if(role==="EMPLOYEE"&&actor===applicant.id&&applicant.role_code==="EMPLOYEE")return true;
  return ["EMPLOYEE","SUB_ADMIN"].includes(role)&&assisted;
}

export const pendingYojanaStatuses = ["PENDING_AGENT","PENDING_ADMIN","CORRECTION_REQUIRED","AWAITING_MARRIAGE","PENDING_FINAL_VERIFICATION","VERIFIED"];
