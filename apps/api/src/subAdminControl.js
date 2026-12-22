import {createHash} from "node:crypto";

const permissions=[
  ["directory.agents.read","Agent Management","View agent directory","/sub-admin/agents","agents"],
  ["directory.levels.read","Agent Management","View agent levels","/sub-admin/levels","levels"],
  ["directory.areas.read","Area Management","View areas","/sub-admin/areas","areas"],
  ["directory.employees.read","Employee Management","View employee directory","/sub-admin/employees","employees"],
  ["directory.designations.read","Employee Management","View employee designations","/sub-admin/designations","designations"],
];
const codes=permissions.map(([code])=>code);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function assignments(client,id){
  const {rows}=await client.query(`SELECT permission_code,granted_at::text,granted_by
      FROM user_permissions WHERE user_id=$1 ORDER BY permission_code`,[id]);
  return rows;
}
function revision(rows){
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}
async function catalog(client){
  const {rows}=await client.query("SELECT code,description FROM permissions WHERE code=ANY($1::text[])",[codes]);
  const registry=new Map(rows.map(row=>[row.code,row.description]));
  return permissions.filter(([code])=>registry.has(code)).map(([code,module,label,route,endpoint])=>({
    code,module,label,route,endpoint:"GET /api/admin/master0607/"+endpoint,description:registry.get(code),
    restriction:"Directory read access only. Editing and approval remain Admin-only."
  }));
}
async function account(client,lock=false){
  const {rows}=await client.query(`SELECT u.id,u.full_name,u.email,u.active,u.created_at,
     u.date_of_birth::text,u.residential_address,d.name AS designation,
     'SA-' || substr(encode(sha256(convert_to(u.id::text,'UTF8')),'hex'),1,32) AS foundation_id,
     (SELECT max(a.created_at) FROM audit_logs a WHERE a.actor_id=u.id) AS last_activity
     FROM users u LEFT JOIN designations d ON d.id=u.designation_id WHERE u.role_code='SUB_ADMIN'
     ${lock?"FOR UPDATE OF u":""}`);
  return rows[0]??null;
}

export function registerSubAdminControl(management,{db,handle,transaction,fail,audit}){
  management.get("/singleton",handle(async(req,res)=>{
    res.set("Cache-Control","no-store").json({account:await account(db)});
  }));
  management.get("/control/permissions",handle(async(req,res)=>{
    const snapshot=await transaction(async client=>{
      const target=await account(client,true);
      const registered=await catalog(client);
      const granted=target?await assignments(client,target.id):[];
      const eligible=new Set(registered.map(item=>item.code));
      return {account:target,catalog:registered,granted:granted.filter(row=>eligible.has(row.permission_code)),
        otherGrants:granted.filter(row=>!eligible.has(row.permission_code)),revision:revision(granted)};
    });
    res.set("Cache-Control","no-store").json(snapshot);
  }));
  management.put("/control/permissions",handle(async(req,res)=>{
    const {targetId,revision:expected,changes,reason}=req.body??{};
    if(typeof targetId!=="string"||!uuid.test(targetId)||typeof expected!=="string"||!/^[0-9a-f]{64}$/.test(expected)||
       typeof reason!=="string"||!reason.trim()||reason.trim().length>500||!Array.isArray(changes)||!changes.length||changes.length>codes.length){
       throw fail(400,"Supply the account, its current permission revision, changes, and an audit reason.");
    }
    const unique=new Set();
    for(const change of changes){
      if(!codes.includes(change?.code)||typeof change.granted!=="boolean"||unique.has(change.code)){
        throw fail(400,"Each change must name a distinct supported permission.");
      }
      unique.add(change.code);
    }
    const result=await transaction(async client=>{
      const target=await account(client,true);
      if(!target||target.id!==targetId)throw fail(409,"The Sub-Admin account changed. Reload permission control.");
      const before=await assignments(client,target.id);
      if(revision(before)!==expected)throw fail(409,"Permissions changed in another session. Reload before saving.");
      const registered=new Set((await catalog(client)).map(entry=>entry.code));
      if(changes.some(change=>!registered.has(change.code)))throw fail(400,"A permission is no longer registered.");
      const current=new Set(before.map(row=>row.permission_code));
      let applied=0;
      for(const {code,granted} of changes){
        if(current.has(code)===granted)continue;
        const action=granted?"GRANT":"REVOKE";
        if(granted)await client.query("INSERT INTO user_permissions(user_id,permission_code,granted_by) VALUES($1,$2,$3)",[target.id,code,req.user.id]);
        else await client.query("DELETE FROM user_permissions WHERE user_id=$1 AND permission_code=$2",[target.id,code]);
        await client.query(`INSERT INTO permission_history(user_id,permission_code,action,changed_by,reason)
          VALUES($1,$2,$3,$4,$5)`,[target.id,code,action,req.user.id,reason.trim()]);
        await audit(client,req.user.id,"PERMISSION_"+action,target.id,{permission_code:code,reason:reason.trim(),previous:!granted,current:granted});
        applied++;
      }
      return {applied,revision:revision(await assignments(client,target.id))};
    });
    res.json(result);
  }));
  management.get("/control/history",handle(async(req,res)=>{
    const target=await account(db);
    const page=Number(req.query.page??1);
    if(!Number.isInteger(page)||page<1||page>10000)throw fail(400,"Invalid page.");
    const action=String(req.query.action??"");
    if(action&&!["GRANT","REVOKE"].includes(action))throw fail(400,"Invalid permission action.");
    if(!target)return res.json({rows:[],total:0,page});
    const query=String(req.query.q??"").trim().slice(0,100);
    const predicate="h.user_id=$1 AND ($2='' OR h.action=$2) AND ($3='' OR strpos(lower(h.permission_code||' '||h.reason||' '||coalesce(p.description,'')||' '||coalesce(a.full_name,'')),lower($3))>0)";
    const joins="FROM permission_history h LEFT JOIN permissions p ON p.code=h.permission_code LEFT JOIN users a ON a.id=h.changed_by";
    const params=[target.id,action,query];
    const [items,count]=await Promise.all([
      db.query(`SELECT h.id,h.permission_code,h.action,h.reason,h.created_at,a.full_name AS actor,p.description,
        (h.action='REVOKE') AS previous,(h.action='GRANT') AS current
        ${joins} WHERE ${predicate} ORDER BY h.created_at DESC,h.id DESC LIMIT 20 OFFSET $4`,[...params,(page-1)*20]),
      db.query(`SELECT count(*)::int AS total ${joins} WHERE ${predicate}`,params),
    ]);
    res.set("Cache-Control","no-store").json({account:target,rows:items.rows.map(item=>{
      const definition=permissions.find(([code])=>code===item.permission_code);
      return {...item,module:definition?.[1]??"Existing registry",label:definition?.[2]??item.description??item.permission_code};
    }),total:count.rows[0].total,page});
  }));
  management.get("/control/security",handle(async(req,res)=>{
    const target=await account(db);
    if(!target)return res.json({account:null,sessions:[],activity:[]});
    const [sessions,activity]=await Promise.all([
      db.query(`SELECT created_at,expires_at FROM sessions WHERE user_id=$1 AND revoked_at IS NULL
        AND expires_at>now() ORDER BY created_at DESC LIMIT 50`,[target.id]),
      db.query(`SELECT a.id,a.action,a.created_at,u.full_name AS actor,a.metadata->>'reason' AS reason
        FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
        WHERE a.actor_id=$1 OR (a.entity_type='USER' AND a.entity_id=$1::uuid::text)
        ORDER BY a.id DESC LIMIT 50`,[target.id]),
    ]);
    res.set("Cache-Control","no-store").json({account:target,sessions:sessions.rows,activity:activity.rows});
  }));
}
