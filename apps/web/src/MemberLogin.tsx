import {lazy, Suspense, useEffect, useRef, useState, type FormEvent} from "react";
import {ArrowRight, Eye, EyeOff, Moon, ShieldCheck, Sun} from "lucide-react";
import FoundationLogo from "./FoundationLogo";
import {memberRequest, MEMBER_TOKEN_KEY} from "./api";
import "./MemberLogin.css";

function UnavailableArtwork() {
  return <div className="member-humanity-fallback"><span>The Life of Humanity</span></div>;
}

const Humanity = lazy(() => import("./MemberLifeOfHumanityAnimation").catch(() => ({default:UnavailableArtwork})));

export interface MemberSession {
  token: string;
  user: {id: string; full_name: string; email: string; role_code: string};
}

function initialTheme() {
  try { return localStorage.getItem("ghhf_member_theme") === "dark"; }
  catch { return false; }
}

export function MemberLogin({onLogin, expired = false}: {
  onLogin: (session: MemberSession) => void;
  expired?: boolean;
}) {
  const [dark, setDark] = useState(initialTheme);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? "Your session has expired. Please sign in again." : "");
  const pending = useRef(false);

  useEffect(() => {
    try { sessionStorage.removeItem("ghhf_member_expired"); } catch {}
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    // Read the live form values so native autofill and password managers work without React change events.
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    if (!email || !password) {
      setError("Enter your email address and password.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await memberRequest("/api/member/login", {
        method: "POST",
        body: JSON.stringify({email, password}),
      });
      localStorage.setItem(MEMBER_TOKEN_KEY, result.token);
      onLogin({token: result.token, user: result.user});
    } catch (problem) {
      setError((problem as Error).message || "Unable to sign in");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function toggleTheme() {
    setDark(!dark);
    try { localStorage.setItem("ghhf_member_theme", dark ? "light" : "dark"); } catch {}
  }

  return <main className="member-login" data-member-theme={dark ? "dark" : "light"}>
    <section className="member-login-visual" aria-label="The Life of Humanity">
      <header className="member-login-brandline">
        <FoundationLogo size={88}/>
        <h1>Githanii Helping Hands Foundation</h1>
      </header>
      <Suspense fallback={<UnavailableArtwork/>}>
        <Humanity dark={dark}/>
      </Suspense>
    </section>
    <section className="member-login-side" aria-label="Member sign in">
      <button type="button" className="member-login-theme-toggle" onClick={toggleTheme}>
        {dark ? <Sun size={17} aria-hidden="true"/> : <Moon size={17} aria-hidden="true"/>}
        {dark ? "Light mode" : "Dark mode"}
      </button>
      <form className="member-login-form" onSubmit={submit} aria-busy={busy}>
        <p className="member-login-eyebrow"><ShieldCheck size={17} aria-hidden="true"/> Secure Member access</p>
        <h2>Welcome back.</h2>
        <p className="member-login-description">Sign in to access your Foundation membership.</p>
        <label htmlFor="member-email">Email address</label>
        <input id="member-email" name="email" type="email" autoComplete="username" required/>
        <label htmlFor="member-password">Password</label>
        <div className="member-login-password">
          <input id="member-password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required/>
          <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={19} aria-hidden="true"/> : <Eye size={19} aria-hidden="true"/>}
          </button>
        </div>
        {error && <p className="member-login-error" role="alert">{error}</p>}
        <button type="submit" className="member-login-submit" disabled={busy}>
          {busy ? "Signing in…" : "Secure Sign In"}
          {!busy && <ArrowRight size={18} aria-hidden="true"/>}
        </button>
        <p className="member-login-secure">Authorized Member access only.</p>
      </form>
      <footer className="member-login-footer">Developed by <strong>NEXSTACK</strong></footer>
    </section>
  </main>;
}

export default MemberLogin;
