const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CAMPAIGN_DETAILS_PATH="/campaign-details";

export function popupIntervalMs(config: string | undefined) {
  const seconds=Number(config);
  return Number.isFinite(seconds)&&seconds>=90&&seconds<=3600?seconds*1000:90000;
}

export function popupQueueSuspended(pathname: string) {
  const path=pathname.replace(/\/+$/,"");
  return path===CAMPAIGN_DETAILS_PATH || path.startsWith(CAMPAIGN_DETAILS_PATH+"/") ||
    ["/admin/donations","/admin/donations-collections","/admin/print-donation-slip"].includes(path);
}

export function remainingPopupDelay(stored: string | null, inMemory: number, now: number) {
  const persisted=Number(stored);
  const valid=Number.isFinite(persisted)&&persisted<=now+3600000?persisted:0;
  return Math.max(0,Math.max(valid,inMemory)-now);
}

export function donationDestination(id: string) {
  return "/admin/donations?"+new URLSearchParams({campaign_id:id});
}

export function campaignDetailsDestination(id: string,title: string) {
  return CAMPAIGN_DETAILS_PATH+"/"+encodeURIComponent(id)+"?"+new URLSearchParams({q:title.slice(0,100)});
}

export function linkedCampaignId(search: string) {
  const params=new URLSearchParams(search);
  const ids=params.getAll("campaign_id");
  return ids.length===1&&uuid.test(ids[0])?ids[0]:null;
}

export function campaignLookupQuery(title: string,page: number) {
  return new URLSearchParams({q:title.slice(0,100).replace(/[\\%_]/g,"\\$&"),page:String(page),pageSize:"100"});
}

export function findCampaignById<T extends {id:string}>(rows:T[],id:string) {
  return rows.find(row=>row.id===id);
}

export function popupRouteAllowsDelivery(pathname:string,role:string) {
  const path=pathname.replace(/\/+$/,"")||"/";
  if(role==="ADMIN")return path==="/admin/overview";
  if(role==="SUB_ADMIN")return path==="/sub-admin/dashboard";
  return path==="/";
}

export function dashboardLoginDestination(hash:string,role:string) {
  const route=hash.replace(/^#/,"").split("?")[0].replace(/\/+$/,"").toLowerCase();
  return role==="ADMIN"&&route==="/admin/donations"?"#/admin/overview":null;
}

let donationIntent:{key:string;campaignId:string}|undefined;

export function issueDonationIntent(campaignId:string) {
  donationIntent={key:crypto.randomUUID(),campaignId};
  return {campaignDonationIntent:donationIntent.key};
}

export function consumeDonationIntent(state:unknown,campaignId:string|null) {
  if(popupPresentationSuppressed||!donationIntent||!state||typeof state!=="object"||!("campaignDonationIntent" in state)||
     state.campaignDonationIntent!==donationIntent.key||campaignId!==donationIntent.campaignId)return false;
  donationIntent=undefined;
  return true;
}

export function clearDonationIntent() {
  donationIntent=undefined;
}

type PopupPolling<T> = {
  blocked:()=>boolean;
  remainingDelay:()=>number;
  fetchNext:(signal:AbortSignal)=>Promise<T|null>;
  claim:(candidate:T,signal:AbortSignal)=>Promise<void>;
  onClaim:()=>void;
  show:(candidate:T)=>void;
  schedule:(callback:()=>void,delay:number)=>number;
  cancel:(timer:number)=>void;
};

export function startCampaignPolling<T>(options:PopupPolling<T>) {
  const controller=new AbortController();
  const {signal}=controller;
  let timer:number|undefined;
  function schedule(delay:number) {
    if(signal.aborted)return;
    if(timer!==undefined)options.cancel(timer);
    timer=options.schedule(()=>{
      timer=undefined;
      void poll();
    },delay);
  }
  async function poll() {
    if(signal.aborted)return;
    if(options.blocked()){schedule(1000);return;}
    const delay=options.remainingDelay();
    if(delay>0){schedule(delay);return;}
    try{
      const candidate=await options.fetchNext(signal);
      if(signal.aborted)return;
      if(candidate){
        if(options.blocked()){schedule(1000);return;}
        const remaining=options.remainingDelay();
        if(remaining>0){schedule(remaining);return;}
        await options.claim(candidate,signal);
        if(signal.aborted)return;
        options.onClaim();
        if(options.blocked()){schedule(1000);return;}
        options.show(candidate);
        return;
      }
    }catch {
      // A concurrent session can win the claim first.
    }
    schedule(30000);
  }
  schedule(0);
  return ()=>{
    controller.abort();
    if(timer!==undefined)options.cancel(timer);
  };
}

export function qaCampaignPopupControl(mode:string,port:string,apiOrigin:string|undefined) {
  return mode==="qa-acceptance"&&port==="5175"&&apiOrigin==="http://localhost:5175";
}

let popupPresentationSuppressed=false;

export const QA_CAMPAIGN_SUPPRESSION_EVENT="ghhf:qa-campaign-presentation";

export function setCampaignPresentationSuppressed(suppressed:boolean) {
  popupPresentationSuppressed=suppressed;
  if(suppressed){
    clearDonationIntent();
    if(typeof window!=="undefined")window.dispatchEvent(new Event(QA_CAMPAIGN_SUPPRESSION_EVENT));
  }
}

export function isCampaignPresentationSuppressed() {
  return popupPresentationSuppressed;
}

export function authorizeCampaignClick(trusted:boolean,origin:string) {
  if(!trusted||popupPresentationSuppressed)return null;
  let consumed=false;
  return (currentRoute:string)=>{
    if(consumed||popupPresentationSuppressed||currentRoute!==origin)return false;
    consumed=true;
    return true;
  };
}

const qaSuppressionKey=(userId:string)=>"ghhf:qa-popup-suppression:"+userId;
export function readQaPopupSuppression(storage:Pick<Storage,"getItem">,userId:string) {
  try{return storage.getItem(qaSuppressionKey(userId))==="true";}catch{return false;}
}
export function writeQaPopupSuppression(storage:Pick<Storage,"setItem">,userId:string,value:boolean) {
  try{storage.setItem(qaSuppressionKey(userId),String(value));}catch{}
}
export function isQaPopupSuppressionKey(key:string|null,userId:string) {
  return key===qaSuppressionKey(userId);
}
