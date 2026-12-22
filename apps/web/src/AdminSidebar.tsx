import {useEffect,useRef,useState} from "react";
import {Activity,Bell,CalendarDays,ChevronDown,Globe,HeartHandshake,LayoutDashboard,
  LifeBuoy,LogOut,MapPin,Settings,ShieldCheck,UserRound,Users,Wallet,X} from "lucide-react";
import {NavLink,useLocation} from "react-router-dom";
import FoundationLogo from "./FoundationLogo";
import {navigation,slug,adminRoute} from "./navigation";
import {CAMPAIGN_DETAILS_PATH} from "./campaignPopupQueue";
import {Overlay} from "./Overlay";

const icons=[LayoutDashboard,Users,UserRound,MapPin,Users,ShieldCheck,Wallet,HeartHandshake,Bell,
  Wallet,Activity,ShieldCheck,CalendarDays,LifeBuoy,Globe,Settings];
const labels:Record<string,string>={Overview:"Executive Overview","Finance Dashboard":"Financial Dashboard",
  "His Claim":"HIS Claim","Sub-Admin Permission History":"Permission History","Broadcast Provider Configuration":"Provider Settings"};
const key="ghhf_admin_sidebar_groups";
const route=adminRoute;
export function adminGroup(path:string){
  if(path.startsWith("/admin/profile/"))return "People Management";
  if(path.startsWith(CAMPAIGN_DETAILS_PATH+"/"))return "Donation & Fundraising";
  return navigation.find(group=>group.pages.some(name=>route(name)===path))?.group;
}
function initialGroups(){
  try{
    const groups:unknown=JSON.parse(localStorage.getItem(key)??"[]");
    return new Set(Array.isArray(groups)?groups.filter((group):group is string=>typeof group==="string"):[]);
  }catch{return new Set<string>();}
}

export default function AdminSidebar({drawer,close,logout}:{drawer:boolean;close:()=>void;logout:()=>void}){
  const location=useLocation();
  const active=adminGroup(location.pathname);
  const [expanded,setExpanded]=useState(initialGroups);
  const mobileClose=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(drawer)mobileClose.current?.focus();
  },[drawer]);
  useEffect(()=>{
    function resize(){if(window.matchMedia("(min-width:1200px)").matches)close();}
    const media=window.matchMedia("(min-width:1200px)");
    media.addEventListener("change",resize);
    return ()=>media.removeEventListener("change",resize);
  },[close]);
  useEffect(()=>{
    if(!active)return;
    setExpanded(previous=>previous.has(active)?previous:new Set([...previous,active]));
  },[active,location.pathname]);
  useEffect(()=>{
    try{localStorage.setItem(key,JSON.stringify([...expanded]));}catch{}
  },[expanded]);
  function toggle(group:string){
    setExpanded(previous=>{
      const next=new Set(previous);
      if(next.has(group))next.delete(group);else next.add(group);
      return next;
    });
  }
  function content(mobile:boolean){
    const prefix=mobile?"drawer":"sidebar";
    return <>
      <div className="admin-sidebar-brand">
        <NavLink to="/admin/overview" onClick={close}>
          <FoundationLogo size={45}/><strong>Githanii Helping<br/>Hands Foundation</strong>
        </NavLink>
        {mobile&&<button ref={mobileClose} type="button" className="icon-button" aria-label="Close navigation" onClick={close}><X size={20}/></button>}
      </div>
      <nav className="admin-sidebar-scroll" aria-label="Administration navigation">
        {navigation.map(({group,pages},index)=>{
          const Icon=icons[index];
          const open=expanded.has(group);
          if(group==="Overview")return <NavLink end key={group} to={route(pages[0])} className="admin-sidebar-overview" onClick={close}>
            <Icon size={17} aria-hidden="true"/><span>Executive Overview</span>
          </NavLink>;
          return <section className="admin-sidebar-group" key={group}>
            <button type="button" className={active===group?"current-group":""} aria-expanded={open}
              aria-controls={prefix+"-"+slug(group)} onClick={()=>toggle(group)}>
              <Icon size={16} aria-hidden="true"/><span>{group}</span><ChevronDown size={14} aria-hidden="true"/>
            </button>
            <ul id={prefix+"-"+slug(group)} hidden={!open}>
              {pages.map(name=><li key={name}><NavLink end to={route(name)} onClick={close}>{labels[name]??name}</NavLink></li>)}
            </ul>
          </section>;
        })}
      </nav>
      <div className="admin-sidebar-footer">
        <button type="button" className="secondary" onClick={()=>{close();logout();}}><LogOut size={17} aria-hidden="true"/> Sign out</button>
      </div>
    </>;
  }
  return <>
    <aside className="admin-sidebar desktop" aria-label="Administration sidebar">{content(false)}</aside>
    {drawer&&<Overlay kind="modal" label="Administration navigation drawer" editable={false} onClose={close}>
      <aside className="admin-sidebar drawer-sidebar">{content(true)}</aside>
    </Overlay>}
  </>;
}
