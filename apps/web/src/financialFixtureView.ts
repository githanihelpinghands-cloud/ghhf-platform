import fixtures from "./qaFinancialFixtures.json";

type FixtureGroup=keyof typeof fixtures;
const ids:Record<FixtureGroup,Set<string>>|null=import.meta.env.MODE==="qa-acceptance"?{
  collections:new Set(fixtures.collections),donations:new Set(fixtures.donations),
  receipts:new Set(fixtures.receipts),agents:new Set(fixtures.agents),
  withdrawals:new Set(fixtures.withdrawals),accounts:new Set(fixtures.accounts),
  mappings:new Set(fixtures.mappings),employees:new Set(fixtures.employees),
}:null;

export function showFinancialRecord(group:FixtureGroup,id:unknown,showFixtures:boolean) {
  return showFixtures||typeof id!=="string"||!ids?.[group].has(id);
}

export async function financialPage<T>(
  page:number,pageSize:number,
  fetchPage:(page:number,size:number)=>Promise<{rows:T[];total:number}>,
  include:(row:T)=>boolean,filterBeforePaging:boolean,stillActive:()=>boolean,
) {
  if(!filterBeforePaging)return fetchPage(page,pageSize);
  const rows:T[]=[];
  let total=0;
  const start=(page-1)*pageSize;
  for(let input=1;stillActive();input++){
    const result=await fetchPage(input,100);
    for(const row of result.rows){
      if(!include(row))continue;
      if(total>=start&&rows.length<pageSize)rows.push(row);
      total++;
    }
    if(result.rows.length<100||input*100>=result.total)break;
  }
  return {rows,total};
}
