import fixtures from "./qaCampaignFixtures.json";

const campaignIds=import.meta.env.MODE==="qa-acceptance"?new Set(fixtures.campaigns):null;
const requestIds=import.meta.env.MODE==="qa-acceptance"?new Set(fixtures.requests):null;
export const qaFixtureControl=import.meta.env.MODE==="qa-acceptance"&&window.location.port==="5175"&&
  import.meta.env.VITE_GHHF_API_ORIGIN==="http://localhost:5175";
const storageKey="ghhf:qa-show-verified-campaign-fixtures";
const eventName="ghhf:qa-fixture-visibility";
export function showQaFixtures() {
  try{return qaFixtureControl&&localStorage.getItem(storageKey)==="true";}catch{return false;}
}
export function setQaFixtureVisibility(value:boolean) {
  if(!qaFixtureControl)return;
  try{localStorage.setItem(storageKey,String(value));}catch{}
  window.dispatchEvent(new Event(eventName));
}
export function subscribeQaFixtures(listener:()=>void) {
  window.addEventListener(eventName,listener);
  window.addEventListener("storage",listener);
  return ()=>{window.removeEventListener(eventName,listener);window.removeEventListener("storage",listener);};
}
export function verifiedCampaignFixture(id:unknown) {return typeof id==="string"&&campaignIds?.has(id)===true;}
export function verifiedRequestFixture(id:unknown) {return typeof id==="string"&&requestIds?.has(id)===true;}
export function allowCampaignFixture(id:unknown) {return !verifiedCampaignFixture(id)||showQaFixtures();}
