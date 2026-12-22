import FoundationLogo from "./FoundationLogo";
import React, { useState } from "react";
import {
  HeartHandshake, ShieldCheck, LockKeyhole, Eye, EyeOff, ArrowRight, Mail
} from "lucide-react";
import { apiRequest, AGENT_TOKEN_KEY } from "./api";

export interface AgentSession {
  token: string;
  user: { id: string; full_name: string; email: string; role_code: string };
}

interface AgentLoginProps {
  onLogin: (session: AgentSession) => void;
  expired?: boolean;
}

export function AgentLogin({ onLogin, expired = false }: AgentLoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? "Your session has expired. Please sign in again." : "");

  React.useEffect(() => {

    try { if (sessionStorage.getItem("ghhf_agent_expired") === "1") sessionStorage.removeItem("ghhf_agent_expired"); } catch {}
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/api/agent/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem(AGENT_TOKEN_KEY, result.token);
      onLogin({ token: result.token, user: result.user });
    } catch (e) {
      setError((e as Error).message || "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="agent-login">
      <section className="agent-login-visual">
        <div className="agent-login-orbit" aria-hidden="true">
          <span className="agent-orbit-ring ring-a" />
          <span className="agent-orbit-ring ring-b" />
          <span className="agent-orbit-ring ring-c" />
          <span className="agent-orbit-core"><HeartHandshake size={72} strokeWidth={1.1} /></span>
          <span className="agent-orbit-node node-a"><ShieldCheck size={20} /></span>
          <span className="agent-orbit-node node-b"><LockKeyhole size={20} /></span>
          <span className="agent-orbit-node node-c"><Mail size={20} /></span>
        </div>
        <div className="agent-login-brandline">
          <span className="agent-login-eyebrow">GITHANII HELPING HANDS FOUNDATION</span>
          <h1>Agent Portal</h1>
          <p>Empowering Communities. Connecting People.</p>
        </div>
        <span className="agent-login-copyright">GITHANII HELPING HANDS FOUNDATION</span>
      </section>

      <section className="agent-login-side">
        <form className="agent-login-form" onSubmit={submit}>
          <div className="agent-login-lock"><FoundationLogo size={40}/></div>
          <span className="agent-login-eyebrow muted">SECURE AGENT ACCESS</span>
          <h2>Sign in to your portal</h2>
          <p className="muted">Authorized Agents and Sub-Agents only.</p>

          <label htmlFor="agent-email">Email or Agent ID</label>
          <input
            id="agent-email"
            type="text"
            autoComplete="username"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="Enter your email or Agent ID"
            required
          />

          <label htmlFor="agent-password">Password</label>
          <div className="agent-login-password">
            <input
              id="agent-password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
            />
            <button
              type="button"
              className="agent-login-eye"
              aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(v => !v)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          {error && <div className="agent-login-error" role="alert">{error}</div>}

          <button className="agent-login-submit" disabled={busy}>
            {busy ? (
              <><span className="agent-login-spinner" /> Signing in…</>
            ) : (
              <>Secure Sign In <ArrowRight size={18} /></>
            )}
          </button>

          <div className="agent-login-secure">
            <ShieldCheck size={15} /> Authorized access only
          </div>
        </form>
        <footer className="agent-login-footer">Developed by NEXSTACK</footer>
      </section>
    </div>
  );
}

export default AgentLogin;