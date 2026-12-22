export const externalChannels=["SMS","WHATSAPP","EMAIL"];

export function simulatedDelivery({database,enabled,channel,settings}) {
  if(database!=="ghhf_finance_qa"||!enabled||!externalChannels.includes(channel)||settings?.mode!=="SIMULATED") {
    return {status:"SKIPPED",provider:"DISABLED"};
  }
  if(settings.fail===true) return {status:"FAILED",provider:"SIMULATED"};
  return {status:"SIMULATED",provider:"SIMULATED"};
}
