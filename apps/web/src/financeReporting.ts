export function exportFinanceRows(filename:string, rows: Record<string,unknown>[]) {
  if(!rows.length)return;
  const columns=[...new Set(rows.flatMap(row=>Object.keys(row)))];
  const cell=(value:unknown)=>{
    const raw=value!==null&&typeof value==="object"?JSON.stringify(value):String(value??"");
    return '"'+(/^\s*[=+@-]|^[\t\r\n]/.test(raw)?"'":"")+raw.replaceAll('"','""')+'"';
  };
  const csv=[columns.map(cell).join(","),...rows.map(row=>columns.map(key=>cell(row[key])).join(","))].join("\r\n");
  const url=URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
  const anchor=document.createElement("a");
  anchor.href=url;
  anchor.download=filename+".csv";
  anchor.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function withdrawalScope(name:string) {
  return name==="Agent Withdrawal"?"AGENT":name==="Customer Withdrawal"?"CUSTOMER":null;
}

export function withdrawalType(payload: Record<string,unknown> | undefined) {
  const type=String(payload?.requestType??payload?.request_type??"").toUpperCase();
  return type==="AGENT"||type==="CUSTOMER"?type:null;
}

export function totalsByCurrency(rows:{amount?:unknown;currency?:unknown}[]) {
  const totals=new Map<string,bigint>();
  for(const row of rows){
    const raw=String(row.amount??"");
    if(!/^\d+(?:\.\d{1,2})?$/.test(raw))continue;
    const currency=String(row.currency||"INR");
    const [whole,decimal=""]=raw.split(".");
    totals.set(currency,(totals.get(currency)??0n)+BigInt(whole)*100n+BigInt(decimal.padEnd(2,"0")));
  }
  return Array.from(totals,([currency,cents])=>({currency,amount:(cents/100n).toLocaleString("en-IN")+"."+(cents%100n).toString().padStart(2,"0")}));
}
