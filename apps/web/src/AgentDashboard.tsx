import FoundationLogo from "./FoundationLogo";
import DeathClaimWorkspace from "./DeathClaimWorkspace";
import YojanaSchemePage from "./YojanaSchemePage";
import YojanaBusinessApplications from "./YojanaBusinessApplications";
import BenefitWorkspace from "./BenefitWorkspace";
import {useLocation,useNavigate} from "react-router-dom";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  LayoutDashboard, User, IdCard, FileText, Users, UserPlus, Network,
  Wallet, Banknote, TrendingUp, PiggyBank, Clock, Landmark, Bell, LogOut,
  Menu, X, Sun, Moon, ChevronRight, Copy, RefreshCw, Search,
  PlusCircle, Megaphone, History, Gift,
} from "lucide-react";
import { AgentOverview } from "./AgentOverview";
import { AgentProfile } from "./AgentProfile";
import { AgentTeam } from "./AgentTeam";
import { AgentMembers } from "./AgentMembers";
import { AgentSubAgents } from "./AgentSubAgents";
import { AgentFundView } from "./AgentFundView";
import { AgentCollectionView } from "./AgentCollectionView";
import { AgentWithdrawalView } from "./AgentWithdrawalView";
import { IncentiveWallet } from "./IncentiveWallet";
import { IncentiveApprovalRequests } from "./IncentiveApprovalRequests";
import { IdentityCardWorkspace } from "./IdentityCards";
import { AppointmentLetter } from "./AppointmentLetter";
import NotificationCenter from "./NotificationCenter";
import { RaiseDonationRequest, MyDonationRequests, ActiveDonationCampaigns, DonationProgress, DonationHistory } from "./AgentDonation";
import { apiRequest, AGENT_TOKEN_KEY } from "./api";

type NavItem = { id: string; label: string; icon: React.ComponentType<{ size?: number }> };
type NavGroup = { label: string; items: NavItem[] };

const AGENT_NAV_GROUPS: NavGroup[] = [
  { label: "Workspace", items: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "profile", label: "Profile", icon: User },
  ]},
  { label: "Network Management", items: [
    { id: "my-team", label: "My Team", icon: Users },
    { id: "my-members", label: "My Members", icon: UserPlus },
    { id: "my-sub-agents", label: "My Sub-Agents", icon: Network },
  ]},
  { label: "Financial Management", items: [
    { id: "fund", label: "Fund", icon: Wallet },
    { id: "collection", label: "Collection", icon: Banknote },
    { id: "incentive-details", label: "Incentive Details", icon: TrendingUp },
    { id: "my-incentive-wallet", label: "My Incentive Wallet", icon: PiggyBank },
    { id: "incentive-approval-requests", label: "Incentive Approval Requests", icon: Clock },
    { id: "withdrawal", label: "Withdrawal", icon: Landmark },
  ]},
  { label: "Yojana Management", items: [
    { id: "beti-padhao", label: "Beti Padhao Yojana", icon: FileText },
    { id: "shaadi", label: "Shaadi Yojana", icon: FileText },
    { id: "yojana-applications", label: "Yojana Requests", icon: FileText },
  ]},
  { label: "Claim Management", items: [
    { id: "my-claim", label: "My Claim", icon: FileText },
    { id: "death-claim", label: "Death Claim", icon: FileText },
    { id: "death-claim-requests", label: "Death Claim Requests", icon: FileText },
  ]},
  { label: "Donation & Fundraising", items: [
    { id: "raise-donation-request", label: "Raise Donation Request", icon: PlusCircle },
    { id: "my-donation-requests", label: "My Donation Requests", icon: FileText },
    { id: "active-donation-campaigns", label: "Active Donation Campaigns", icon: Megaphone },
    { id: "donation-progress", label: "Donation Progress", icon: TrendingUp },
    { id: "donation-history", label: "Donation History", icon: History },
  ]},
  { label: "Documents", items: [
    { id: "id-card", label: "ID Card", icon: IdCard },
    { id: "appointment-letter", label: "Appointment Letter", icon: FileText },
  ]},
  { label: "Communication", items: [
    { id: "notifications", label: "Notification Center", icon: Bell },
  ]},
];

const SUB_AGENT_NAV_GROUPS: NavGroup[] = [
  { label: "Workspace", items: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "profile", label: "Profile", icon: User },
  ]},
  { label: "Financial Management", items: [
    { id: "fund", label: "Fund", icon: Wallet },
    { id: "collection", label: "Collection", icon: Banknote },
    { id: "incentive-details", label: "Incentive Details", icon: TrendingUp },
    { id: "my-incentive-wallet", label: "My Incentive Wallet", icon: PiggyBank },
    { id: "incentive-approval-requests", label: "Incentive Approval Requests", icon: Clock },
    { id: "withdrawal", label: "Withdrawal", icon: Landmark },
  ]},
  { label: "Yojana Management", items: [
    { id: "beti-padhao", label: "Beti Padhao Yojana", icon: FileText },
    { id: "shaadi", label: "Shaadi Yojana", icon: FileText },
  ]},
  { label: "Claim Management", items: [
    { id: "my-claim", label: "My Claim", icon: FileText },
    { id: "death-claim", label: "Death Claim", icon: FileText },
  ]},
  { label: "Donation & Fundraising", items: [
    { id: "raise-donation-request", label: "Raise Donation Request", icon: PlusCircle },
    { id: "my-donation-requests", label: "My Donation Requests", icon: FileText },
    { id: "active-donation-campaigns", label: "Active Donation Campaigns", icon: Megaphone },
    { id: "donation-progress", label: "Donation Progress", icon: TrendingUp },
    { id: "donation-history", label: "Donation History", icon: History },
  ]},
  { label: "Documents", items: [
    { id: "id-card", label: "ID Card", icon: IdCard },
    { id: "appointment-letter", label: "Appointment Letter", icon: FileText },
  ]},
  { label: "Communication", items: [
    { id: "notifications", label: "Notification Center", icon: Bell },
  ]},
];

export function AgentDashboard({ session, token, onLogout, onSessionExpired }: { session?: any; token?: string; onLogout?: () => void; onSessionExpired?: () => void }) {
  const {search: locationSearch} = useLocation();
  const navigate=useNavigate();
  const [activeView, setActiveView] = useState("dashboard");
  useEffect(() => {
    const view = new URLSearchParams(locationSearch).get("view");
    if (["withdrawal","my-incentive-wallet","collection","my-donation-requests","yojana-applications","my-claim","death-claim","death-claim-requests","id-card"].includes(view ?? "")) setActiveView(view!);
  }, [locationSearch]);
  const [signoutOpen, setSignoutOpen] = useState(false);
  const contentRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [activeView]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser] = useState<any>(session?.user || null);
  const [referralData, setReferralData] = useState<any>(null);
  const [notificationCount, setNotificationCount] = useState(0);
  const [isDark, setIsDark] = useState(false);

  // Persist the session token synchronously (before child effects run) so the
  // first page's API calls are authenticated and do not flash "Login required".
  if (token && token !== localStorage.getItem(AGENT_TOKEN_KEY)) {
    localStorage.setItem(AGENT_TOKEN_KEY, token);
  }

  useEffect(() => {

  }, []);

  useEffect(() => {
    if (token && token !== localStorage.getItem(AGENT_TOKEN_KEY)) {
      localStorage.setItem(AGENT_TOKEN_KEY, token);
    }
  }, [token]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("ghhf-theme");
    // Light is the default for new Agent sessions; respect an explicit saved preference.
    const dark = savedTheme === "dark";
    setIsDark(dark);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    localStorage.setItem("ghhf-theme", next ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", next ? "dark" : "light");
  };

  const sessionExpiredRef = useRef(false);
  const handleSessionExpired = useCallback(() => {
    if (sessionExpiredRef.current) return;
    sessionExpiredRef.current = true;
    try {
      localStorage.removeItem(AGENT_TOKEN_KEY);
      localStorage.removeItem("ghhf_agent_session");
    } catch {}
    if (onSessionExpired) {
      onSessionExpired();
    } else {
      window.location.hash = "#/agent/login?expired=1";
    }
  }, [onSessionExpired]);

  const fetchUser = useCallback(async () => {
    try {
      const response = await apiRequest("/api/auth/me");
      setUser(response);
      if (["AGENT","SUB_AGENT"].includes(response.role_code)) {
        const details=await apiRequest("/api/agent/profile");
        setUser({...response, agent_number:details.accountDetails?.agentNumber});
      }
      if (response.role_code === "AGENT" || response.role_code === "SUB_AGENT") {
        const referral = await apiRequest("/api/agent/referral");
        setReferralData(referral);
      }
    } catch (error: any) {
      if (error?.status === 401) {
        handleSessionExpired();
        return;
      }
      console.error("Failed to fetch user:", error);
    }
  }, [handleSessionExpired]);

  const fetchNotificationCount = useCallback(async () => {
    try {
      const response = await apiRequest("/api/notification-center?unread=true&pageSize=1");
      setNotificationCount(response.unread || 0);
    } catch (error) {
      console.error("Failed to fetch notification count:", error);
    }
  }, []);

  useEffect(() => {
    fetchUser();
    fetchNotificationCount();
    const interval = setInterval(fetchNotificationCount, 60000);
    return () => clearInterval(interval);
  }, [fetchUser, fetchNotificationCount]);

  const navGroups = user?.role_code === "AGENT" ? AGENT_NAV_GROUPS : SUB_AGENT_NAV_GROUPS;
  const navItems = navGroups.flatMap(g => g.items);
  const activeItem = navItems.find(i => i.id === activeView);
  const [search, setSearch] = useState("");
  const searchResults = search.trim()
    ? navItems.filter(i => i.label.toLowerCase().includes(search.trim().toLowerCase()))
    : [];

  const renderView = () => {
    const commonProps = { request: apiRequest, token: localStorage.getItem(AGENT_TOKEN_KEY) || "", onRefresh: fetchUser };
    switch (activeView) {
      case "dashboard": return <AgentOverview {...commonProps} onNavigate={setActiveView} />;
      case "profile": return <><AgentProfile {...commonProps} user={user} /><div className="admin-yojana-r7"><YojanaBusinessApplications token={commonProps.token} profile /></div></>;
      case "id-card": return <IdentityCardWorkspace token={commonProps.token}/>;
      case "appointment-letter": return <AppointmentLetter {...commonProps} user={user} />;
      case "my-team": return <AgentTeam {...commonProps} />;
      case "my-members": return <AgentMembers {...commonProps} />;
      case "my-sub-agents": return <AgentSubAgents {...commonProps} />;
      case "fund": return <AgentFundView {...commonProps} />;
      case "beti-padhao": return <YojanaSchemePage token={commonProps.token} scheme="BETI_PADHAO"/>;
      case "shaadi": return <YojanaSchemePage token={commonProps.token} scheme="SHAADI"/>;
      case "yojana-applications": return <div className="admin-yojana-r7"><YojanaBusinessApplications token={commonProps.token} network={user?.role_code==="AGENT"} profile={user?.role_code!=="AGENT"}/></div>;
      case "death-claim": return <DeathClaimWorkspace token={commonProps.token}/>;
      case "death-claim-requests": return user?.role_code==="AGENT"?<DeathClaimWorkspace token={commonProps.token} mode="network"/>:null;
      case "my-claim":
        return <BenefitWorkspace key={activeView} token={commonProps.token} his={true} pageName="My Claim" roleCode={user?.role_code || "AGENT"} />;
      case "collection": return <AgentCollectionView {...commonProps} user={user} />;
      case "incentive-details": return <IncentiveApprovalRequests {...commonProps} viewMode="details" />;
      case "my-incentive-wallet": return <IncentiveWallet {...commonProps} />;
      case "incentive-approval-requests": return <IncentiveApprovalRequests {...commonProps} viewMode="requests" />;
      case "withdrawal": return <AgentWithdrawalView {...commonProps} parent={user?.role_code==="AGENT"} onOpenWallet={()=>{setActiveView("my-incentive-wallet");navigate("/agent/dashboard?view=my-incentive-wallet")}} />;
      case "notifications": return <NotificationCenter token={localStorage.getItem(AGENT_TOKEN_KEY) || ""} userId={user?.id || ""} close={() => {setActiveView("dashboard"); void fetchNotificationCount();}} />;
      case "raise-donation-request": return <RaiseDonationRequest {...commonProps} />;
      case "my-donation-requests": return <MyDonationRequests {...commonProps} />;
      case "active-donation-campaigns": return <ActiveDonationCampaigns {...commonProps} />;
      case "donation-progress": return <DonationProgress {...commonProps} />;
      case "donation-history": return <DonationHistory {...commonProps} />;
      default: return <AgentOverview {...commonProps} />;
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch (error) {
      console.error("Logout failed:", error);
    }
    localStorage.removeItem(AGENT_TOKEN_KEY);
    if (onLogout) onLogout();
    else window.location.href = "/login";
  };

  const copyReferral = () => {
    if (referralData?.referralLink) navigator.clipboard.writeText(referralData.referralLink);
  };

  return (
    <div className={`agent-app ${collapsed ? "sidebar-collapsed" : ""}`}>
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <aside className={`agent-sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="agent-sidebar-brand">
          <div className="agent-logo">
            <FoundationLogo/>
            <span>GHHF</span>
          </div>
          <button className="agent-sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
            <X size={18} />
          </button>
        </div>

        {user && (
          <div className="agent-user-card">
            <div className="agent-avatar">{user.full_name?.charAt(0).toUpperCase()}</div>
            <div className="agent-user-meta">
              <span className="agent-user-name">{user.full_name}</span>
              <span className="agent-user-role">{user.role_code}</span>
            </div>
          </div>
        )}

        <nav className="agent-nav">
          {navGroups.map(group => (
            <div className="agent-nav-group" key={group.label}>
              <div className="agent-nav-group-label">{group.label}</div>
              <ul>
                {group.items.map(item => {
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <button
                        className={`agent-nav-item ${activeView === item.id ? "active" : ""}`}
                        onClick={() => { setActiveView(item.id); setSidebarOpen(false);
                          if(["withdrawal","my-incentive-wallet","my-claim","death-claim","death-claim-requests"].includes(item.id)) navigate("/agent/dashboard?view="+item.id);
                          else if(locationSearch) navigate("/agent/dashboard"); }}
                        title={item.label}
                      >
                        <Icon size={18} />
                        <span className="agent-nav-label">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="agent-sidebar-footer">
          <button className="agent-nav-item signout" onClick={() => setSignoutOpen(true)} title="Sign out">
            <LogOut size={18} />
            <span className="agent-nav-label">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="agent-shell">
        <header className="agent-header">
          <div className="agent-header-left">
            <button className="agent-hamburger" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
              <Menu size={20} />
            </button>
            <button className="agent-collapse" onClick={() => setCollapsed(c => !c)} aria-label="Toggle sidebar">
              <ChevronRight size={18} />
            </button>
            <div className="agent-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search pages…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {searchResults.length > 0 && (
                <div className="agent-search-results">
                  {searchResults.map(r => (
                    <button key={r.id} onClick={() => { setActiveView(r.id); setSearch(""); }}>
                      <r.icon size={16} /> {r.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <nav className="agent-breadcrumb">
              <span>Agent Dashboard</span>
              <ChevronRight size={14} />
              <strong>{activeItem?.label || "Dashboard"}</strong>
            </nav>
          </div>
          <div className="agent-header-actions">
            <button className="agent-icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="agent-icon-btn agent-notif-btn" onClick={() => setActiveView("notifications")} aria-label="Notifications">
              <Bell size={18} />
              {notificationCount > 0 && <span className="agent-notif-badge">{notificationCount > 99 ? "99+" : notificationCount}</span>}
            </button>
          </div>
        </header>

        <main className="agent-content" ref={contentRef}>
          <div className="agent-content-inner">{renderView()}</div>
        </main>

        <footer className="agent-footer">
          <span>© {new Date().getFullYear()} GHHF. All rights reserved.</span>
          <span className="agent-footer-brand">Powered by <strong>NEXSTACK</strong></span>
        </footer>
      </div>

      {signoutOpen && (
        <div className="modal-overlay" onClick={() => setSignoutOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <header className="modal-header"><h3>Sign out</h3><button className="close-btn" onClick={() => setSignoutOpen(false)} aria-label="Close">✕</button></header>
            <div className="modal-body">
              <p>Are you sure you want to sign out of the Agent Portal?</p>
              <div className="form-actions">
                <button className="secondary" onClick={() => setSignoutOpen(false)}>Cancel</button>
                <button className="primary" onClick={() => { setSignoutOpen(false); handleLogout(); }}>Sign out</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AgentDashboard;
