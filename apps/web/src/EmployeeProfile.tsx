import {useEffect,useState} from "react";
import {IdCard} from "lucide-react";
import {employeeRequest} from "./api";

interface Profile {
  full_name:string;
  employee_number:string|null;
  designation_name:string|null;
  department:string|null;
  employment_status:string;
  email:string;
  phone:string|null;
  address:string|null;
  joining_date:string|null;
}

export default function EmployeeProfile(){
  const [profile,setProfile]=useState<Profile>();
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    employeeRequest<{profile:Profile}>("/employee/profile",{signal:controller.signal}).then(
      result=>setProfile(result.profile),
      failure=>{if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:"Unable to load the employee profile.");}
    );
    return ()=>controller.abort();
  },[]);
  if(error)return <p role="alert">{error}</p>;
  if(!profile)return <p role="status">Loading employee profile…</p>;

  const fields=[
    ["Designation",profile.designation_name],
    ["Department",profile.department],
    ["Joining date",profile.joining_date],
    ["Employment status",profile.employment_status],
    ["Email",profile.email],
    ["Phone",profile.phone],
    ["Address",profile.address]
  ];

  return <section className="employee-profile-page">
    <header className="employee-profile-header">
      <IdCard aria-hidden="true" size={38}/>
      <div>
        <h1>{profile.full_name}</h1>
        <p>{profile.employee_number??"Employee number unavailable"}</p>
      </div>
    </header>
    <dl className="employee-profile-card">
      {fields.map(([label,value])=><div className="employee-profile-field-row" key={label}>
        <dt className="employee-profile-field-label">{label}</dt>
        <dd className="employee-profile-field-value">{value??"Not recorded"}</dd>
      </div>)}
    </dl>
  </section>;
}
