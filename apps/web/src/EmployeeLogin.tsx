import PremiumFoundationAnimation from "./PremiumFoundationAnimation";
import FoundationLogo from "./FoundationLogo";
import "./EmployeeLogin.css";
import React, { useState } from "react";
import { ShieldCheck, Eye, EyeOff, ArrowRight } from "lucide-react";
import { apiRequest, EMPLOYEE_TOKEN_KEY } from "./api";

export interface EmployeeSession {
  token: string;
  user: { id: string; full_name: string; email: string; role_code: string };
}

interface EmployeeLoginProps {
  onLogin: (session: EmployeeSession) => void;
  expired?: boolean;
}

export function EmployeeLogin({ onLogin, expired = false }: EmployeeLoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dark,setDark] = useState(() => localStorage.getItem("ghhf_employee_theme") === "dark");
  function toggleTheme() {
    const next = !dark;
    localStorage.setItem("ghhf_employee_theme",next ? "dark" : "light");
    setDark(next);
  }
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? "Your session has expired. Please sign in again." : "");

  React.useEffect(() => {

    try { if (sessionStorage.getItem("ghhf_employee_expired") === "1") sessionStorage.removeItem("ghhf_employee_expired"); } catch {}
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/api/employee/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem(EMPLOYEE_TOKEN_KEY, result.token);
      onLogin({ token: result.token, user: result.user });
    } catch (e) {
      setError((e as Error).message || "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="employee-login" data-login-theme={dark ? "dark" : "light"}>
      <section className="employee-login-visual">
        <PremiumFoundationAnimation/>
        <div className="employee-login-brandline">
          <FoundationLogo size={84}/>
          <span className="employee-login-eyebrow">GITHANII HELPING HANDS FOUNDATION</span>
          <h1>Working Together. Creating Impact.</h1>
          <p>Empowering our workforce to build a better tomorrow.</p>
        </div>

      </section>

      <section className="employee-login-side">
        <form className="employee-login-form" onSubmit={submit}>
          <div className="employee-login-lock"><FoundationLogo size={40}/></div>

          <h2>Sign in to your portal</h2>
          <p className="employee-login-intro">Use your Foundation employee account.</p>

          <label htmlFor="employee-email">Work email</label>
          <input
            id="employee-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="name@example.com"
            required
          />

          <label htmlFor="employee-password">Password</label>
          <div className="employee-login-password">
            <input
              id="employee-password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
            />
            <button
              type="button"
              className="employee-login-eye"
              aria-label={visible ? "Hide password" : "Show password"}
              aria-controls="employee-password"
              onClick={() => setVisible(v => !v)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {error && <div className="employee-login-error" role="alert">{error}</div>}

          <button type="submit" className="employee-login-submit" disabled={busy} aria-busy={busy}>
            {busy ? (
              <><span className="employee-login-spinner" aria-hidden="true" /> Signing in…</>
            ) : (
              <>Secure Sign In <ArrowRight size={18} /></>
            )}
          </button>

          <div className="employee-login-secure">
            <ShieldCheck size={15} /> Authorized access only
          </div>
        </form>
        <footer className="employee-login-footer">
          <button type="button" className="employee-login-theme" onClick={toggleTheme}>{dark ? "Light mode" : "Dark mode"}</button>
          <span>Developed by NEXSTACK</span>
        </footer>
      </section>
    </main>
  );
}

export default EmployeeLogin;
