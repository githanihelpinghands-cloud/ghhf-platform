import {navigation,slug} from "./navigation";
type Trace = {
  at:string; previous:string; destination:string; component:string; reason:string;
  campaignId:string|null; explicitClick:boolean; suppression:boolean; stack?:string;
};
type Trigger={component:string;reason:string;explicitClick:boolean;campaignId?:string};
const key="ghhf:qa-navigation-trace:v1";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const adminPaths=new Set(navigation.flatMap(group=>group.pages.map(page=>"/admin/"+slug(page))));
let installed=false;
let suppression=false;
let intent:Trigger|undefined;

export function navigationTarget(url:string) {
  try{
    const parsed=new URL(url,"http://localhost:5175");
    const [path,query=""]=parsed.hash.slice(1).split("?",2);
    const route=path==="/"||adminPaths.has(path.replace(/\/+$/,""))
      ?path:/^\/campaign-details\/[0-9a-f-]+$/i.test(path)?"/campaign-details/:id":path?"[other route]":"/";
    const id=new URLSearchParams(query).get("campaign_id")??path.match(/^\/campaign-details\/([^/]+)$/)?.[1];
    return {route,campaignId:id&&uuid.test(id)?id:null};
  }catch{return {route:"[invalid route]",campaignId:null};}
}

function readTrace():Trace[] {
  try{return JSON.parse(sessionStorage.getItem(key)||"[]");}catch{return [];}
}
function append(previous:string,destination:string,trigger:Trigger,stack?:string) {
  if(!installed)return;
  const from=navigationTarget(previous);
  const to=navigationTarget(destination);
  const trace:Trace={
    at:new Date().toISOString(),previous:from.route,destination:to.route,
    component:trigger.component,reason:trigger.reason,
    campaignId:trigger.campaignId&&uuid.test(trigger.campaignId)?trigger.campaignId:to.campaignId,
    explicitClick:trigger.explicitClick,suppression,
    stack:stack?.split("\n").slice(1,9).map(line=>line.replace(/\?[^)\s]*/g,"").replace(/#[^)\s]*/g,"")).join("\n")
  };
  try{sessionStorage.setItem(key,JSON.stringify([...readTrace().slice(-149),trace]));}catch{}
}

export function traceSuppression(value:boolean) {
  suppression=value;
  if(installed)append(window.location.href,window.location.href,{
    component:"QA popup control",reason:value?"suppression enabled":"suppression disabled",explicitClick:false
  });
}

export function withNavigationTrace<T>(trigger:Trigger,work:()=>T) {
  const previous=intent;
  intent=trigger;
  try{return work();}finally{intent=previous;}
}

export function installQaNavigationTrace() {
  if(installed)return ()=>{};
  installed=true;
  let previous=window.location.href;
  let explicit:Trigger|undefined;
  let clickTimer:number|undefined;
  const click=(event:MouseEvent)=>{
    if(!event.isTrusted||!(event.target instanceof Element))return;
    const element=event.target.closest("a,button");
    if(!element)return;
    explicit={component:element.tagName==="A"?"Dashboard link":"Dashboard button",
      reason:element.tagName==="A"?"trusted link click":"trusted button click",explicitClick:true};
    window.clearTimeout(clickTimer);
    clickTimer=window.setTimeout(()=>{explicit=undefined;},0);
  };
  document.addEventListener("click",click,true);
  const push=history.pushState;
  const replace=history.replaceState;
  const wrap=(original:History["pushState"],reason:string):History["pushState"]=>function(this:History,data,unused,url){
    const from=window.location.href;
    original.call(this,data,unused,url);
    const to=window.location.href;
    if(from!==to)append(from,to,intent??explicit??{component:"History API",reason,explicitClick:false},new Error().stack);
    previous=to;
  };
  const observedPush=wrap(push,"pushState");
  const observedReplace=wrap(replace,"replaceState");
  history.pushState=observedPush;history.replaceState=observedReplace;
  const observe=()=>{
    const current=window.location.href;
    if(previous!==current)append(previous,current,intent??explicit??{component:"Browser history",reason:"hash or Back/Forward",explicitClick:false});
    previous=current;
  };
  window.addEventListener("hashchange",observe);
  window.addEventListener("popstate",observe);
  const last=readTrace().at(-1);
  const lastRoute=last?.destination&&adminPaths.has(last.destination)?"/#"+last.destination:previous;
  const controlled=Boolean(navigator.serviceWorker?.controller);
  append(lastRoute,previous,{component:"QA frontend",
    reason:controlled?"page initialized with controlling service worker":"page initialized without controlling service worker",explicitClick:false});
  return ()=>{
    installed=false;
    if(history.pushState===observedPush)history.pushState=push;
    if(history.replaceState===observedReplace)history.replaceState=replace;
    document.removeEventListener("click",click,true);
    window.removeEventListener("hashchange",observe);
    window.removeEventListener("popstate",observe);
    window.clearTimeout(clickTimer);
  };
}

export function exportQaNavigationTrace() {
  if(!installed)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(readTrace(),null,2)],{type:"application/json"}));
  const download=document.createElement("a");
  download.href=url;
  download.download="ghhf-qa-navigation-trace.json";
  download.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
