import {EMPLOYEE_TOKEN_KEY} from "./api";

export const apiOrigin=(import.meta.env.VITE_GHHF_API_ORIGIN||"http://localhost:4001").replace(/\/$/,"");

export function saveEmployeeFile(blob:Blob,name:string){
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;
  link.download=name;
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function downloadEmployeeDocument(id:string){
  const token=localStorage.getItem(EMPLOYEE_TOKEN_KEY)??"";
  const response=await fetch(apiOrigin+"/api/employee/documents/"+encodeURIComponent(id)+"/download",{
    headers:{Authorization:"Bearer "+token}
  });
  if(!response.ok)throw new Error("The document is unavailable for download.");
  saveEmployeeFile(await response.blob(),"employee-document.pdf");
}
