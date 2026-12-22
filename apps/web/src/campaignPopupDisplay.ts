const identifier=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\s+|$)/i;

export function campaignTitle(title: string) {
  return title.trim().replace(identifier,"").trim() || "Donation campaign";
}

const rupees=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2,minimumFractionDigits:2});
export function formatRupees(amount: string) {
  const value=Number(amount);
  return amount.trim()&&Number.isFinite(value)?rupees.format(value):"Unavailable";
}

export function campaignProgress(collected: string,target: string) {
  const total=Number(target), received=Number(collected);
  if(!Number.isFinite(total)||!Number.isFinite(received)||total<=0||received<=0)return 0;
  return received/total*100;
}

export function remainingCampaignTime(deadline: string,now: number) {
  const milliseconds=Date.parse(deadline)-now;
  if(!Number.isFinite(milliseconds))return "Deadline unavailable";
  if(milliseconds<=0)return "Campaign ended";
  const minutes=Math.ceil(milliseconds/60000);
  const days=Math.floor(minutes/1440), hours=Math.floor(minutes%1440/60);
  return days+"d "+hours+"h "+minutes%60+"m remaining";
}

export function canRecordCampaignDonation(isAuthorized: boolean,settings: unknown) {
  return isAuthorized&&typeof settings==="object"&&settings!==null&&
    "internal_finance_enabled" in settings&&settings.internal_finance_enabled===true;
}
