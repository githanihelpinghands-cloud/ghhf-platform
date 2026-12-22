'use client';
import {useEffect,useRef,useState} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import Link from 'next/link';
import {Menu,Moon,Sun,ChevronDown,ArrowUpRight} from 'lucide-react';
import {portals} from '../lib/site';
import './registration.css';
import './nav-directory.css';

export function Header({dashboardOrigin,labels={}}:{dashboardOrigin:string;labels?:Record<string,string>}){
 const pathname=usePathname(),router=useRouter(),hindi=pathname==='/hi';
 const navigation=[
  ['Home','/',[]],
  ['About Us','/about',[['Mission & Vision','/mission'],['Objectives','/objectives'],['Management','/management'],['Our Team','/team']]],
  ['Our Work','/work',[['Solutions','/solutions'],['Impact','/impact'],['News','/news']]],
  ['Our Projects','/projects',[]],
  ['Schemes','/eligibility',[['Beti Yojana','/beti-yojana'],['Shaadi Yojana','/shaadi-yojana'],['Membership','/membership']]],
  ['Events','/events',[]],
  [hindi?'प्रदर्शनी':'Gallery & Certificates','/gallery',[['Gallery','/gallery'],['Certificates','/certifications']]],
  [hindi?'हमसे संपर्क करें':'Contact Us','/contact',[['Contact Us','/contact'],[hindi?"अध्यक्ष का संदेश":"President's Message",'/presidents-message']]],
 ] as const;
 const [mobile,setMobile]=useState(false);
 const [expanded,setExpanded]=useState('');
 const hovered=useRef('');
 const header=useRef<HTMLElement>(null);
 const login=useRef<HTMLButtonElement>(null);
 const registration=useRef<HTMLButtonElement>(null);
 const mobileButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  try{if(pathname==='/'&&localStorage.getItem('ghhf-language')==='hi')router.replace('/hi');}catch{}
 },[pathname,router]);
 useEffect(()=>{
  const dismiss=(event:PointerEvent)=>{
   if(event.target instanceof Node&&!header.current?.contains(event.target)){setExpanded('');setMobile(false);}
  };
  document.addEventListener('pointerdown',dismiss);
  return ()=>document.removeEventListener('pointerdown',dismiss);
 },[]);
 function close(){setExpanded('');setMobile(false);}
 function toggleTheme(){
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem('ghhf-theme',next);}catch{}
 }
 function focusLogin(which:'first'|'last'){
  setExpanded('login');
  requestAnimationFrame(()=>{
   const options=header.current?.querySelectorAll<HTMLAnchorElement>('#role-login a');
   if(options?.length)options[which==='first'?0:options.length-1].focus();
  });
 }
 return <header className="nav-shell" ref={header} onKeyDown={event=>{
  if(event.key==='Escape'){
   if(expanded){setExpanded('');if(expanded==='login')login.current?.focus();else if(expanded==='registration')registration.current?.focus();else header.current?.querySelector<HTMLButtonElement>('[aria-expanded=true].group-toggle')?.focus();}
   else if(mobile){setMobile(false);mobileButton.current?.focus();}
  }
 }}>
  <a className="skip" href="#main">Skip to content</a>
  <Link className="brand" href="/" onClick={close}><img src="/foundation.png" alt="" width="45" height="45"/><span><strong>GHHF FOUNDATION</strong><small>Githanii Helping Hands Foundation</small></span></Link>
  <button className="menu-toggle" ref={mobileButton} onClick={()=>{setMobile(!mobile);setExpanded('');}} aria-expanded={mobile} aria-controls="main-navigation"><Menu size={19}/> Menu</button>
  <nav id="main-navigation" className={mobile?'open':''} aria-label="Main navigation">
   {navigation.map(([name,href,children])=>{
    if(href==='/gallery'||href==='/contact'){
     const open=expanded===name;
     return <div key={href} className="nav-group nav-directory"
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&open)setExpanded('')}}
      onPointerEnter={e=>{if(e.pointerType==='mouse'&&!mobileButton.current?.offsetWidth&&!open){hovered.current=name;setExpanded(name)}}}
      onPointerLeave={e=>{if(e.pointerType==='mouse'&&hovered.current===name&&!e.currentTarget.contains(document.activeElement)){hovered.current='';setExpanded('')}}}>
      <button className="group-toggle" data-active={children.some(([,path])=>pathname===path)} aria-expanded={open}
       onClick={()=>{setExpanded(open&&hovered.current!==name?'':name);hovered.current=''}}>{name}<ChevronDown size={13}/></button>
      {open&&<ul>{children.map(([label,path])=><li key={path}><Link href={path} aria-current={pathname===path?'page':undefined} onClick={close}>{hindi?labels[path]??label:label}</Link></li>)}</ul>}
     </div>
    }
    return <div className="nav-group" key={name}>
    <div className="nav-pair"><Link href={href} onClick={close}>{labels[href]??name}</Link>
    {!!children.length&&<button className="group-toggle" aria-label={name+' pages'} aria-expanded={expanded===name} onClick={()=>setExpanded(expanded===name?'':name)}><ChevronDown size={13}/></button>}</div>
    {!!children.length&&expanded===name&&<ul>{children.map(([label,path])=><li key={path}><Link href={path} onClick={close}>{labels[path]??label}</Link></li>)}</ul>}
   </div>})}
   <div className="nav-group registration-dropdown">
    <button type="button" ref={registration} aria-expanded={expanded==='registration'} aria-controls="registration-links"
      onClick={()=>setExpanded(expanded==='registration'?'':'registration')}
      onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();setExpanded('registration');requestAnimationFrame(()=>header.current?.querySelector<HTMLAnchorElement>('#registration-links a')?.focus());}}}>
      {hindi?'पंजीकरण':'Registration'} <ChevronDown size={14}/>
    </button>
    <ul id="registration-links" hidden={expanded!=='registration'}>
     <li><Link href={'/membership-registration'+(hindi?'?lang=hi':'')} onClick={close}>{hindi?'सदस्यता पंजीकरण':'Membership Registration'}</Link></li>
     <li><Link href={'/agent-registration'+(hindi?'?lang=hi':'')} onClick={close}>{hindi?'एजेंट पंजीकरण':'Agent Registration'}</Link></li>
    </ul>
   </div>
   <div className="nav-group role-dropdown">
    <button className="login-button" ref={login} aria-controls="role-login" aria-expanded={expanded==='login'} onClick={()=>setExpanded(expanded==='login'?'':'login')} onKeyDown={event=>{
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();focusLogin(event.key==='ArrowDown'?'first':'last');}
    }}>Login <ChevronDown size={14}/></button>
    <ul id="role-login" hidden={expanded!=='login'} onKeyDown={event=>{
      const options=Array.from(event.currentTarget.querySelectorAll('a'));
      const position=options.indexOf(document.activeElement as HTMLAnchorElement);
      const next={ArrowDown:(position+1)%options.length,ArrowUp:(position+options.length-1)%options.length,Home:0,End:options.length-1}[event.key];
      if(next!==undefined){event.preventDefault();options[next]?.focus();}
    }}>{portals.map(([name,route])=><li key={name}><a href={dashboardOrigin+'/#'+route} onClick={close}>{name} Login <ArrowUpRight size={13}/></a></li>)}</ul>
   </div>
  </nav>
  <div className="nav-tools">
   <Link className="language" href={hindi?'/':'/hi'} lang={hindi?'en':'hi'} onClick={()=>{close();try{localStorage.setItem('ghhf-language',hindi?'en':'hi');}catch{}}}>{hindi?'EN':'हिन्दी'}</Link>
   <button className="theme-switch" onClick={toggleTheme} aria-label="Toggle light or dark theme"><Sun size={17} className="sun"/><Moon size={17} className="moon"/></button>
   <Link className="nav-donate" href="/donate" onClick={close}>Donate Now <ArrowUpRight size={14}/></Link>
  </div>
 </header>;
}
