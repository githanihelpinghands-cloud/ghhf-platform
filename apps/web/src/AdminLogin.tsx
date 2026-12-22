import {lazy,Suspense,useRef,useState,type FormEvent} from "react";
import {ArrowRight,Eye,EyeOff,Moon,ShieldCheck,Sun} from "lucide-react";
import FoundationLogo from "./FoundationLogo";

function Still(){return <div className="quantum-fallback" role="img" aria-label="Quantum Genesis executive console"><span>Quantum Genesis</span><strong>OS</strong></div>;}
const Quantum=lazy(()=>import("./AdminQuantumAnimation").catch(()=>({default:Still})));

export default function AdminLogin({theme,toggle,authenticate}:{
  theme:"light"|"dark";toggle:()=>void;authenticate:(email:string,password:string)=>Promise<void>;
}){
  const [visible,setVisible]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const pending=useRef(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current)return;
    const values=new FormData(event.currentTarget);
    const email=String(values.get("email")??"").trim();
    const password=String(values.get("password")??"");
    if(!email||!password){setError("Enter your email and password.");return;}
    pending.current=true;
    setBusy(true);setError("");
    try{await authenticate(email,password);}
    catch(reason){setError((reason as Error).message||"Unable to sign in.");}
    finally{pending.current=false;setBusy(false);}
  }
  return <main className="admin-login" data-admin-theme={theme}>
    <section className="admin-login-visual" aria-label="Quantum Genesis OS">
      <header className="admin-login-brand"><FoundationLogo size={88}/>
        <div><h1>Githanii Helping Hands Foundation</h1><p>Executive administration</p></div>
      </header>
      <Suspense fallback={<Still/>}><Quantum dark={theme==="dark"}/></Suspense>
    </section>
    <section className="admin-login-side" aria-label="Administrator sign in">
      <button type="button" className="admin-login-theme" onClick={toggle}>
        {theme==="dark"?<Sun size={17} aria-hidden="true"/>:<Moon size={17} aria-hidden="true"/>}
        {theme==="dark"?"Light mode":"Dark mode"}
      </button>
      <form className="admin-login-form" onSubmit={submit} aria-busy={busy}>
        <p className="admin-login-kicker"><ShieldCheck size={17} aria-hidden="true"/> Administration portal</p>
        <h2>Executive Access</h2>
        <p className="admin-login-description">Sign in to manage Foundation operations securely.</p>
        <label htmlFor="admin-email">Email address</label>
        <input id="admin-email" name="email" type="email" autoComplete="username" required/>
        <label htmlFor="admin-password">Password</label>
        <div className="admin-login-password">
          <input id="admin-password" name="password" type={visible?"text":"password"} autoComplete="current-password" required/>
          <button type="button" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(!visible)}>
            {visible?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}
          </button>
        </div>
        {error&&<p className="admin-login-error" role="alert">{error}</p>}
        <button className="admin-login-submit" type="submit" disabled={busy}>
          {busy?"Signing in…":<>Secure Sign In <ArrowRight size={17} aria-hidden="true"/></>}
        </button>
      </form>
      <footer>Developed by <strong>NEXSTACK</strong></footer>
    </section>
  </main>;
}
