import {calendarMonths} from "./yojanaRules.js";

const day = 86400000;
const daysBetween = (from,to) => Math.round((Date.parse(to)-Date.parse(from))/day);

export function assessMembership({activation=null,months,asOf}){
  if(!activation)return {activated_on:null,required_months:months,eligible_from:null,
    remaining_months:null,remaining_days:null,completion_percent:null,status:"PENDING",
    reason:"Qualifying Foundation membership activation is pending verification."};
  const eligibleFrom=calendarMonths(activation,months);
  let remainingMonths=0;
  if(asOf<eligibleFrom){
    while(calendarMonths(asOf,remainingMonths+1)<=eligibleFrom)remainingMonths++;
  }
  const completed=asOf>=eligibleFrom;
  return {activated_on:activation,required_months:months,eligible_from:eligibleFrom,remaining_months:remainingMonths,
    remaining_days:completed?0:daysBetween(calendarMonths(asOf,remainingMonths),eligibleFrom),
    completion_percent:Math.max(0,Math.min(100,Math.floor(100*daysBetween(activation,asOf)/daysBetween(activation,eligibleFrom)))),
    status:completed?"ELIGIBLE":"INELIGIBLE",
    reason:completed?null:"The required qualifying Foundation membership period was incomplete on the assessment date."};
}
