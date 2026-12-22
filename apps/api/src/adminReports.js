import {db} from "./db.js";

export async function reportPage(req,pageOptions,source,searchColumns,sort,parameters=[],extraFilters={}){
  const {page,pageSize,offset}=pageOptions(req);
  const values=[...parameters];
  const bind=value=>"$"+values.push(value);
  const conditions=[];
  const q=typeof req.query.q==="string"?req.query.q.trim().slice(0,100):"";
  if(q) {
    const value=bind("%"+q+"%");
    conditions.push("("+searchColumns.map(column=>column+"::text ILIKE "+value).join(" OR ")+")");
  }
  for(const [key,column] of Object.entries({status:"status",...extraFilters})){
    if(typeof req.query[key]==="string"&&req.query[key]) conditions.push(column+" = "+bind(req.query[key].slice(0,100)));
  }
  if(typeof req.query.since==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.since)){
    conditions.push("created_at >= "+bind(req.query.since)+"::date");
  }
  const where=conditions.length?" WHERE "+conditions.join(" AND "):"";
  const countValues=[...values];
  const limit=bind(pageSize);
  const skip=bind(offset);
  const [records,count]=await Promise.all([
    db.query("SELECT * FROM ("+source+") records"+where+" ORDER BY "+sort+" LIMIT "+limit+" OFFSET "+skip,values),
    db.query("SELECT count(*)::int AS total FROM ("+source+") records"+where,countValues)
  ]);
  return {rows:records.rows,total:count.rows[0].total,page,pageSize};
}
