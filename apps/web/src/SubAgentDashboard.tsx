import FoundationLogo from "./FoundationLogo";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  LayoutDashboard, User, Users, UserPlus, History, Wallet, Banknote,
  Clock, CheckCircle2, XCircle, FileText, TrendingUp, PiggyBank, Landmark,
  Megaphone, Gift, HeartHandshake, ShieldCheck, Bell, LogOut, Menu, X,
  Sun, Moon, ChevronRight, Copy, UserCheck, ClipboardList, Settings, Search,
} from "lucide-react";
import { AgentOverview } from "./AgentOverview";
import { AgentProfile } from "./AgentProfile";
import YojanaSchemePage from "./YojanaSchemePage";
import YojanaBusinessApplications from "./YojanaBusinessApplications";
import DeathClaimWorkspace from "./DeathClaimWorkspace";
import {useLocation} from "react-router-dom";
import { AgentMembers } from "./AgentMembers";
import { AgentFundView } from "./AgentFundView";
import { AgentCollectionView } from "./AgentCollectionView";
import { IncentiveWallet } from "./IncentiveWallet";
import { IncentiveApprovalRequests } from "./IncentiveApprovalRequests";
import { AgentWithdrawalView } from "./AgentWithdrawalView";
import { RaiseDonationRequest, MyDonationRequests, ActiveDonationCampaigns, DonationProgress, DonationHistory } from "./AgentDonation";
import { IdentityCardWorkspace } from "./IdentityCards";
import { AppointmentLetter } from "./AppointmentLetter";
import NotificationCenter from "./NotificationCenter";
import { subAgentRequest, SUBAGENT_TOKEN_KEY } from "./api";
import BenefitWorkspace from "./BenefitWorkspace";

type NavItem = { id: string; label: string; icon: React.ComponentType<{ size?: number }> };
type NavGroup = { label: string; items: NavItem[] };

const NAV: NavGroup[] = [
  { label: "Workspace", items: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "profile", label: "My Profile", icon: User },
    { id: "my-parent-agent", label: "My Parent Agent", icon: UserCheck },
  ]},
  { label: "Member Management", items: [
    { id: "add-member", label: "Add Member", icon: UserPlus },
    { id: "my-members", label: "My Members", icon: Users },
    { id: "member-collection-history", label: "Member Collection History", icon: History },
  ]},
  { label: "Collection Management", items: [
    { id: "add-collection", label: "Add Collection", icon: Banknote },
    { id: "all-collections", label: "All Collections", icon: ClipboardList },
    { id: "pending-collections", label: "Pending Collections", icon: Clock },
    { id: "approved-collections", label: "Approved Collections", icon: CheckCircle2 },
    { id: "rejected-collections", label: "Rejected Collections", icon: XCircle },
  ]},
  { label: "Incentive & Finance", items: [
    { id: "incentive-details", label: "Incentive Details", icon: TrendingUp },
    { id: "my-incentive-wallet", label: "My Incentive Wallet", icon: PiggyBank },
    { id: "withdrawal-request", label: "Withdrawal Request", icon: Landmark },
    { id: "withdrawal-history", label: "Withdrawal History", icon: History },
  ]},
  { label: "Donation & Fundraising", items: [
    { id: "raise-donation-request", label: "Raise Donation Request", icon: Megaphone },
    { id: "my-donation-requests", label: "My Donation Requests", icon: FileText },
    { id: "active-donation-campaigns", label: "Active Donation Campaigns", icon: Gift },
    { id: "donation-progress", label: "Donation Progress", icon: TrendingUp },
    { id: "donation-history", label: "Donation History", icon: History },
  ]},
  { label: "Yojana Management", items: [
    { id: "beti-padhao", label: "Beti Padhao Yojana", icon: HeartHandshake },
    { id: "shaadi-yojana", label: "Shaadi Yojana", icon: HeartHandshake },
    { id: "my-applications", label: "My Applications", icon: ClipboardList },
  ]},
  { label: "Claim Management", items: [
    { id: "my-claim", label: "My Claim", icon: FileText },
    { id: "death-claim", label: "Death Claim", icon: HeartHandshake },
  ]},
  { label: "Documents", items: [
    { id: "id-card", label: "ID Card", icon: ShieldCheck },
    { id: "appointment-letter", label: "Appointment Letter", icon: FileText },
  ]},
  { label: "Communication", items: [
    { id: "notifications", label: "Notification Center", icon: Bell },
  ]},
];

function ConfigRequired({ title }: { title: string }) {
  return (
    <section className="panel">
      <header className="panel-header"><h2><Settings size={18} /> {title}</h2></header>
      <div className="config-notice">
        <h4>Configuration Required</h4>
        <p>This service is not yet configured by the administrator. Please contact your Parent Agent or GHHF administrator.</p>
      </div>
    </section>
  );
}

function ParentAgentView({ request }: { request: any }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    request("/api/agent/profile").then((p: any) => {
      const parentId = p?.accountDetails?.parentAgentId;
      if (!parentId) { setLoading(false); return; }
      request(`/api/agent/sub-agents/${parentId}`).then(setData).catch(() => setData(null)).finally(() => setLoading(false));
    }).catch(() => setLoading(false));
  }, [request]);
  if (loading) return <div className="loading">Loading…</div>;
  if (!data) return <div className="panel"><div className="config-notice"><h4>Parent Agent</h4><p>No authorized Parent Agent relationship is configured.</p></div></div>;
  return (
    <section className="panel">
      <header className="panel-header"><h2><UserCheck size={18} /> My Parent Agent</h2></header>
      <div className="profile-card">
        <div className="profile-photo">{data.full_name?.charAt(0)}</div>
        <h3>{data.full_name}</h3>
        <p className="agent-id">Registration ID: {data.agent_number || "—"}</p>
        <p className="agent-code">Area: {data.area_name || "—"}</p>
      </div>
    </section>
  );
}

export function SubAgentDashboard({ session, token, onLogout }: { session?: any; token?: string; onLogout?: () => void }) {
  const [activeView, setActiveView] = useState("dashboard");
  const location=useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser] = useState<any>(session?.user || null);
  const [notificationCount, setNotificationCount] = useState(0);
  const [isDark, setIsDark] = useState(false);
  const contentRef = useRef<HTMLElement>(null);
  const signoutRef = useRef(false);

  useEffect(() => {
    const view=new URLSearchParams(location.search).get("view");
    if(view==="my-applications"||view==="death-claim"||view==="id-card")setActiveView(view);
  },[location.key,location.search]);
  useEffect(() => { if (contentRef.current) contentRef.current.scrollTop = 0; }, [activeView]);
  useEffect(() => {
    const saved = localStorage.getItem("ghhf-theme");
    const dark = saved === "dark";
    setIsDark(dark);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, []);
  const toggleTheme = () => { const n = !isDark; setIsDark(n); localStorage.setItem("ghhf-theme", n ? "dark" : "light"); document.documentElement.setAttribute("data-theme", n ? "dark" : "light"); };

  const handleSessionExpired = useCallback(() => {
    if (signoutRef.current) return;
    signoutRef.current = true;
    try { localStorage.removeItem(SUBAGENT_TOKEN_KEY); localStorage.removeItem("ghhf_subagent_session"); sessionStorage.setItem("ghhf_subagent_expired", "1"); } catch {}
    onLogout?.();
  }, [onLogout]);

  const fetchUser = useCallback(async () => {
    try { setUser(await subAgentRequest("/api/auth/me")); } catch (e: any) { if (e?.status === 401) handleSessionExpired(); }
  }, [handleSessionExpired]);
  const fetchNotif = useCallback(async () => {
    try { const r = await subAgentRequest("/api/notification-center/?unreadOnly=true&limit=1"); setNotificationCount(r.total || 0); } catch {}
  }, []);
  useEffect(() => { fetchUser(); fetchNotif(); const i = setInterval(fetchNotif, 60000); return () => clearInterval(i); }, [fetchUser, fetchNotif]);

  const allItems = NAV.flatMap(g => g.items);
  const activeItem = allItems.find(i => i.id === activeView);
  const [search, setSearch] = useState("");
  const searchResults = search.trim() ? allItems.filter(i => i.label.toLowerCase().includes(search.toLowerCase())) : [];

  const renderView = () => {
    const p = { request: subAgentRequest, token: localStorage.getItem(SUBAGENT_TOKEN_KEY) || "", onRefresh: fetchUser, user };
    switch (activeView) {
      case "dashboard": return <AgentOverview {...p} onNavigate={setActiveView} />;
      case "profile": return <><AgentProfile {...p} user={user} /><div className="admin-yojana-r7"><YojanaBusinessApplications token={p.token} profile/></div></>;
      case "my-parent-agent": return <ParentAgentView request={subAgentRequest} />;
      case "add-member": return <AgentMembers {...p} />;
      case "my-members": return <AgentMembers {...p} />;
      case "member-collection-history": return <AgentCollectionView {...p} />;
      case "add-collection": return <AgentCollectionView {...p} />;
      case "all-collections": return <AgentCollectionView {...p} />;
      case "pending-collections": return <AgentCollectionView {...p} />;
      case "approved-collections": return <AgentCollectionView {...p} />;
      case "rejected-collections": return <AgentCollectionView {...p} />;
      case "incentive-details": return <IncentiveApprovalRequests {...p} viewMode="details" />;
      case "my-incentive-wallet": return <IncentiveWallet {...p} />;
      case "withdrawal-request": return <AgentWithdrawalView {...p} />;
      case "withdrawal-history": return <AgentWithdrawalView {...p} />;
      case "raise-donation-request": return <RaiseDonationRequest {...p} />;
      case "my-donation-requests": return <MyDonationRequests {...p} />;
      case "active-donation-campaigns": return <ActiveDonationCampaigns {...p} />;
      case "donation-progress": return <DonationProgress {...p} />;
      case "donation-history": return <DonationHistory {...p} />;
      case "id-card": return <IdentityCardWorkspace token={p.token}/>;
      case "appointment-letter": return <AppointmentLetter {...p} user={user} />;
      case "notifications": return <NotificationCenter token={p.token} userId={user?.id || ""} close={() => setActiveView("dashboard")}
        resolveDestination={destination=>destination.replace(/^\/agent\/dashboard\?view=yojana-applications(?=&|$)/,"/sub-agent/dashboard?view=my-applications")} />;
      case "beti-padhao": return <YojanaSchemePage token={p.token} scheme="BETI_PADHAO"/>;
      case "shaadi-yojana": return <YojanaSchemePage token={p.token} scheme="SHAADI"/>;
      case "my-applications": return <div className="admin-yojana-r7"><YojanaBusinessApplications token={p.token} profile/></div>;
      case "my-claim": return <BenefitWorkspace token={localStorage.getItem(SUBAGENT_TOKEN_KEY) || ""} his={true} pageName="My Claim" roleCode="SUB_AGENT" />;
      case "death-claim": return <DeathClaimWorkspace token={p.token}/>;
      default: return <AgentOverview {...p} onNavigate={setActiveView} />;
    }
  };

  const handleLogout = async () => {
    try { await subAgentRequest("/api/auth/logout", { method: "POST" }); } catch {}
    try { localStorage.removeItem(SUBAGENT_TOKEN_KEY); localStorage.removeItem("ghhf_subagent_session"); } catch {}
    if (onLogout) onLogout(); else window.location.hash = "#/sub-agent/login";
  };
  const copyReferral = () => {};

  return (
    <div className={`agent-app ${collapsed ? "sidebar-collapsed" : ""}`}>
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`agent-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="agent-sidebar-brand">
          <div className="agent-logo"><FoundationLogo/><span>GHHF</span></div>
          <button className="agent-sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar"><X size={18} /></button>
        </div>
        {user && (
          <div className="agent-user-card">
            <div className="agent-avatar">{user.full_name?.charAt(0).toUpperCase()}</div>
            <div className="agent-user-meta"><span className="agent-user-name">{user.full_name}</span><span className="agent-user-role">SUB_AGENT</span></div>
          </div>
        )}
        <nav className="agent-nav">
          {NAV.map(group => (
            <div className="agent-nav-group" key={group.label}>
              <div className="agent-nav-group-label">{group.label}</div>
              <ul>
                {group.items.map(item => {
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <button className={`agent-nav-item ${activeView === item.id ? "active" : ""}`} onClick={() => { setActiveView(item.id); setSidebarOpen(false); }} title={item.label}>
                        <Icon size={18} /><span className="agent-nav-label">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="agent-sidebar-footer">
          <button className="agent-nav-item signout" onClick={handleLogout} title="Sign out"><LogOut size={18} /><span className="agent-nav-label">Sign out</span></button>
        </div>
      </aside>

      <div className="agent-shell">
        <header className="agent-header">
          <div className="agent-header-left">
            <button className="agent-hamburger" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar"><Menu size={20} /></button>
            <button className="agent-collapse" onClick={() => setCollapsed(c => !c)} aria-label="Toggle sidebar"><ChevronRight size={18} /></button>
            <div className="agent-search"><Search size={16} /><input type="search" placeholder="Search pages…" value={search} onChange={e => setSearch(e.target.value)} />
              {searchResults.length > 0 && <div className="agent-search-results">{searchResults.map(r => <button key={r.id} onClick={() => { setActiveView(r.id); setSearch(""); }}><r.icon size={16} /> {r.label}</button>)}</div>}
            </div>
            <nav className="agent-breadcrumb"><span>Sub-Agent Portal</span><ChevronRight size={14} /><strong>{activeItem?.label || "Dashboard"}</strong></nav>
          </div>
          <div className="agent-header-actions">
            <button className="agent-icon-btn" onClick={toggleTheme} aria-label="Toggle theme">{isDark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button className="agent-icon-btn agent-notif-btn" onClick={() => setActiveView("notifications")} aria-label="Notifications"><Bell size={18} />{notificationCount > 0 && <span className="agent-notif-badge">{notificationCount > 99 ? "99+" : notificationCount}</span>}</button>
          </div>
        </header>
        <main className="agent-content" ref={contentRef}><div className="agent-content-inner">{renderView()}</div></main>
        <footer className="agent-footer"><span>© {new Date().getFullYear()} GHHF. All rights reserved.</span><span className="agent-footer-brand">Powered by <strong>NEXSTACK</strong></span></footer>
      </div>
    </div>
  );
}

export default SubAgentDashboard;
