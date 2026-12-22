import {CalendarDays,Clock3} from "lucide-react";
import {Overlay} from "./Overlay";
import "./membershipEligibility.css";

export type MembershipEligibility={required_months:number;activated_on:string|null;eligible_from:string|null;
  remaining_months:number|null;remaining_days:number|null;completion_percent:number|null;
  status:"ELIGIBLE"|"INELIGIBLE"|"PENDING";reason:string|null};

export default function MembershipEligibilityPopup({result,atDeath=false,onClose}:{
  result:MembershipEligibility;atDeath?:boolean;onClose:()=>void;
}){
  const pending=result.status==="PENDING";
  const title=atDeath&&!pending?"Membership incomplete at date of death":"Membership Eligibility Pending";
  const count=(value:number|null,unit:string)=>value+" "+unit+(value===1?"":"s");
  const remaining=count(result.remaining_months,"month")+" and "+count(result.remaining_days,"day");
  return <Overlay label={title} kind="modal" editable={false} onClose={onClose}>
    <section className="membership-gate-panel">
      <header><CalendarDays aria-hidden="true"/><h2>{title}</h2><button className="secondary" onClick={onClose}>Close</button></header>
      <p>Required membership duration: {result.required_months} calendar months.</p>
      {pending?<p>{result.reason}</p>:<>
        <div className="membership-gate-numbers">
          <div><CalendarDays aria-hidden="true"/><strong>{result.remaining_months}</strong><span>{atDeath?"Months short":"Months remaining"}</span></div>
          <div><Clock3 aria-hidden="true"/><strong>{result.remaining_days}</strong><span>{atDeath?"Days short":"Days remaining"}</span></div>
        </div>
        <label>Membership completion {result.completion_percent}%<progress max={100} value={result.completion_percent??0}/></label>
        <dl><div><dt>Verified membership activation</dt><dd>{result.activated_on}</dd></div>
          <div><dt>{atDeath?"Nine-month threshold date":"Eligibility date"}</dt><dd>{result.eligible_from}</dd></div></dl>
        <p>{atDeath?"The deceased person was "+remaining+" short on the date of death. Waiting longer cannot change eligibility on that date.":
          "You can apply after completing the remaining "+remaining+" of qualifying Foundation membership."}</p>
      </>}
      <button className="primary" onClick={onClose}>Understood</button>
    </section>
  </Overlay>;
}
