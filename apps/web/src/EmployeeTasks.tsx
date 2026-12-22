import {useEffect,useState,type FormEvent} from "react";
import {employeeRequest} from "./api";

const views={
  "assigned-tasks":{title:"Assigned Tasks",states:["assigned","accepted"]},
  "in-progress":{title:"In Progress",states:["in_progress","returned_for_correction"]},
  "submitted-for-approval":{title:"Submitted for Approval",states:["submitted_for_approval"]},
  "completed-tasks":{title:"Completed Tasks",states:["completed"]},
  "task-history":{title:"Task History",states:null}
} as const;

type Tab=keyof typeof views;
type Update={id:string;created_at:string;status:string;progress_percentage:number;review_remarks:string|null};
type Task={id:string;task_title:string;task_description:string|null;priority:string;status:string;deadline:string;progress_percentage:number|null;created_at:string};
const readable=(value:string)=>value.replaceAll("_"," ");

export default function EmployeeTasks({activeTab="assigned-tasks"}:{activeTab?:Tab}){
  const [tasks,setTasks]=useState<Task[]|null>(null);
  const [revision,refresh]=useState(0);
  const [loadError,setLoadError]=useState("");
  const [editing,setEditing]=useState<string|null>(null);
  const [updates,setUpdates]=useState<Update[]|null>(null);
  const [historyError,setHistoryError]=useState("");
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const view=views[activeTab];
  useEffect(()=>{
    const controller=new AbortController();
    setLoadError("");
    void employeeRequest<{tasks:Task[]}>("/employee/tasks",{signal:controller.signal})
      .then(result=>setTasks(result.tasks),error=>{
        if(!controller.signal.aborted)setLoadError(error instanceof Error?error.message:"Unable to load tasks.");
      });
    return ()=>controller.abort();
  },[revision]);
  useEffect(()=>{
    if(!editing||activeTab!=="task-history")return;
    const controller=new AbortController();
    setUpdates(null);
    setHistoryError("");
    void employeeRequest<{updates:Update[]}>("/employee/tasks/"+editing+"/history",{signal:controller.signal})
      .then(result=>setUpdates(result.updates),error=>{
        if(!controller.signal.aborted)setHistoryError(error instanceof Error?error.message:"Unable to load task history.");
      });
    return ()=>controller.abort();
  },[editing,activeTab]);

  async function save(event:FormEvent<HTMLFormElement>,id:string){
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const progressPercentage=Number(fields.get("progress"));
    setSaving(true);
    setMessage("");
    try{
      await employeeRequest("/employee/tasks/"+id+"/progress",{method:"POST",
        body:JSON.stringify({progressPercentage,reviewRemarks:fields.get("remarks")})});
      setEditing(null);
      setMessage(progressPercentage===100?"Task submitted for Admin approval.":"Task progress saved.");
      refresh(value=>value+1);
    }catch(error){setMessage(error instanceof Error?error.message:"Unable to save task.");}
    finally{setSaving(false);}
  }
  const visible=tasks?.filter(task=>!view.states||view.states.some(state=>state===task.status));
  return <section className="employee-page">
    <header className="employee-page-header"><h1>{view.title}</h1><p>Assignments recorded for your employee account.</p></header>
    <div className="employee-section">
      {message&&<p role="status">{message}</p>}
      {loadError?<p role="alert">{loadError}</p>:!visible?<p role="status">Loading tasks…</p>:visible.length===0?<p>No tasks in this view.</p>:
        <div className="employee-record-grid">{visible.map(task=><article className="employee-record-card" key={task.id}>
          <header><h2>{task.task_title}</h2><span className="status-badge">{readable(task.status)}</span></header>
          {task.task_description&&<p>{task.task_description}</p>}
          <dl><div><dt>Priority</dt><dd>{readable(task.priority)}</dd></div>
            <div><dt>Due</dt><dd>{new Date(task.deadline).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</dd></div>
            <div><dt>Progress</dt><dd>{task.progress_percentage??0}%</dd></div></dl>
          <progress max={100} value={task.progress_percentage??0} aria-label={"Progress for "+task.task_title}/>
          {activeTab==="task-history"?<>
            <button type="button" aria-expanded={editing===task.id} onClick={()=>setEditing(editing===task.id?null:task.id)}>View task history</button>
            {editing===task.id&&<div>
              {historyError?<p role="alert">{historyError}</p>:!updates?<p role="status">Loading history…</p>:<ol>
                <li>Assigned · {new Date(task.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</li>
                {updates.map(update=><li key={update.id}>{readable(update.status)} · {update.progress_percentage}% · {new Date(update.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}{update.review_remarks&&<p>{update.review_remarks}</p>}</li>)}
              </ol>}
            </div>}
          </>:["assigned","accepted","in_progress","returned_for_correction"].includes(task.status)&&(
            editing===task.id?<form className="employee-admin-fields" onSubmit={event=>void save(event,task.id)}>
              <label>Progress (%) <input type="number" name="progress" min="0" max="100" required defaultValue={task.progress_percentage??0}/></label>
              <label>Remarks <textarea name="remarks" maxLength={2000}/></label>
              <button type="submit" disabled={saving}>Save progress</button>
            </form>:<button type="button" onClick={()=>setEditing(task.id)}>Update progress</button>
          )}
        </article>)}</div>}
    </div>
  </section>;
}
