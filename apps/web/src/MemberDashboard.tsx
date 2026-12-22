import { useLocation, useNavigate } from "react-router-dom";
import React, { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard, User, IdCard, FileText, Users, UserPlus, Network,
  Banknote, TrendingUp, PiggyBank, Clock, Bell, LogOut, Menu, X,
  Sun, Moon, ShieldCheck, PlusCircle, Megaphone, History, Gift,
  Camera, Activity, CalendarDays, Rocket, CirclePlay, Archive,
  CheckCircle2, Calendar, CircleMinus, Headphones, Award, LockKeyhole,
  ShieldAlert, Download, MapPin, AlertCircle, Image as ImageIcon,
  CreditCard, Building2, ChevronRight, ChevronLeft, ArrowUpRight,
  Eye, EyeOff, Search, RefreshCw, CheckCircle, XCircle, AlertTriangle,
  Info, Home, Briefcase, GraduationCap, Stethoscope, Heart, Star,
  Target, BarChart2, PieChart, LineChart, Settings, HelpCircle, Mail,
  Phone, Calendar as CalendarIcon, Shield, Key, Layers, Grid,
  Zap, Flame, Leaf, Cloud, Moon as MoonIcon, Sun as SunIcon,
  Monitor, Smartphone, Tablet, Printer, FileCheck, FileX, FilePlus,
  FileMinus, Folder, FolderOpen, Archive as ArchiveIcon,
  BookOpen, BookMarked, Library, Award as AwardIcon, Medal,
  Trophy, Flag, Anchor, Compass, Map, Globe, Link, Unlink,
  Share2, Copy, Edit, Delete, Plus, Minus,
  Maximize, Minimize, RotateCcw, RotateCw, FlipHorizontal,
  FlipVertical, Crop, ZoomIn, ZoomOut,
} from "lucide-react";
import { memberRequest, MEMBER_TOKEN_KEY } from "./api";
import { ApiError } from "./api";
import FoundationLogo from "./FoundationLogo";
import { IdentityCardWorkspace } from "./IdentityCards";
import BenefitWorkspace from "./BenefitWorkspace";
import DeathClaimWorkspace from "./DeathClaimWorkspace";
import { Master17Broadcast } from "./Master17Broadcast";
import YojanaSchemePage from "./YojanaSchemePage";
import NotificationCenter from "./NotificationCenter";
import AnimatedCommunityScene from "./AnimatedCommunityScene";
import "./MemberDashboard.css";

interface MemberOverview {
  membership: { status: string; number: string; activation_date: string | null; joining_date: string | null };
  profile: { full_name: string; email: string; phone: string | null; date_of_birth: string | null; address: string | null; gender: string | null };
  stats: { donations_approved: number; pending_applications: number; active_donation_requests: number };
  recentActivity: { id: string; type: string; title: string; date: string; status: string; amount?: number }[];
  schemes: { id: string; name: string; description: string; eligibility: string; status: string }[];
  announcements: { id: string; title: string; content: string; date: string; }[];
}

interface MemberSession {
  token: string;
  user: { id: string; full_name: string; email: string; role_code: string };
}

const MEMBER_NAV_GROUPS = [
  {
    label: "OVERVIEW",
    items: [
      { id: "overview", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "PROFILE & MEMBERSHIP",
    items: [
      { id: "profile", label: "My Profile", icon: User },
      { id: "membership", label: "My Membership", icon: IdCard },
      { id: "id-card", label: "Membership ID Card", icon: CreditCard },
      { id: "kyc-documents", label: "KYC Documents", icon: FileText },
      { id: "bank-details", label: "Bank Details", icon: Banknote },
    ],
  },
  {
    label: "MY PAYMENTS & CONTRIBUTIONS",
    items: [
      { id: "payment-history", label: "My Payment History", icon: History },
      { id: "receipts", label: "My Receipts", icon: FileCheck },
    ],
  },
  {
    label: "DONATIONS & FUNDRAISING",
    items: [
      { id: "make-donation", label: "Make a Donation", icon: PlusCircle },
      { id: "raise-donation-request", label: "Raise Donation Request", icon: FileText },
      { id: "my-donation-requests", label: "My Donation Requests", icon: FileText },
      { id: "active-donation-campaigns", label: "Active Campaigns", icon: Megaphone },
      { id: "donation-progress", label: "Campaign Progress", icon: TrendingUp },
    ],
  },
  {
    label: "FOUNDATION SCHEMES",
    items: [
      { id: "beti-yojana", label: "Beti Yojana", icon: FileText },
      { id: "shaadi-yojana", label: "Shaadi Yojana", icon: FileText },
      { id: "my-applications", label: "My Applications", icon: FileText },
    ],
  },
  {
    label: "CLAIMS MANAGEMENT",
    items: [
      { id: "my-claim-his", label: "HIS Claim", icon: FileText },
      { id: "death-claim", label: "Death Claim", icon: FileText },
      { id: "claim-history", label: "Claim History", icon: History },
    ],
  },
  {
    label: "COMMUNICATION & SUPPORT",
    items: [
      { id: "notifications", label: "Notifications", icon: Bell },
      { id: "announcements", label: "Announcements", icon: Grid },
      { id: "complaints", label: "Complaints", icon: AlertTriangle },
      { id: "contact", label: "Contact Foundation", icon: Phone },
    ],
  },
  {
    label: "SETTINGS",
    items: [
      { id: "appearance", label: "Appearance", icon: Sun },
      { id: "change-password", label: "Change Password", icon: LockKeyhole },
      { id: "security", label: "Security", icon: Shield },
    ],
  },
];

export function MemberDashboard({
  session,
  token,
  onLogout,
  onSessionExpired,
}: {
  session: MemberSession;
  token: string;
  onLogout: () => void;
  onSessionExpired: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [overview, setOverview] = useState<MemberOverview | null>(null);
  const [error, setError] = useState<string>("");
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ghhf_member_theme") === "dark";
    } catch { return false; }
  });
  const [activePage, setActivePage] = useState(() => {
    const routeMap: Record<string, string> = {
      "/member/profile": "profile",
      "/member/membership": "membership",
      "/member/id-card": "id-card",
      "/member/kyc-documents": "kyc-documents",
      "/member/bank-details": "bank-details",
      "/member/payment-history": "payment-history",
      "/member/receipts": "receipts",
      "/member/make-donation": "make-donation",
      "/member/raise-donation-request": "raise-donation-request",
      "/member/my-donation-requests": "my-donation-requests",
      "/member/active-donation-campaigns": "active-donation-campaigns",
      "/member/donation-progress": "donation-progress",
      "/member/beti-yojana": "beti-yojana",
      "/member/shaadi-yojana": "shaadi-yojana",
      "/member/my-applications": "my-applications",
      "/member/my-claim-his": "my-claim-his",
      "/member/death-claim": "death-claim",
      "/member/claim-history": "claim-history",
      "/member/notifications": "notifications",
      "/member/announcements": "announcements",
      "/member/complaints": "complaints",
      "/member/contact": "contact",
      "/member/appearance": "appearance",
      "/member/change-password": "change-password",
      "/member/security": "security",
    };
    return routeMap[location.pathname] ?? "overview";
  });

  useEffect(() => {
    const controller = new AbortController();
    void memberRequest<MemberOverview>("/api/member/overview", { signal: controller.signal })
      .then(setOverview, (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && failure.status === 401) onSessionExpired();
        else setError(failure instanceof Error ? failure.message : "Unable to load member overview.");
      });
    return () => controller.abort();
  }, [session.token, onSessionExpired]);

  useEffect(() => {
    const view = new URLSearchParams(location.search).get("view");
    if (view) setActivePage(view);
  }, [location.pathname, location.search]);

  const toggleTheme = () =>
    setIsDark((prev) => {
      try { localStorage.setItem("ghhf_member_theme", !prev ? "dark" : "light"); } catch {}
      return !prev;
    });

  const toggleSidebar = () => setSidebarOpen(!sidebarOpen);
  const closeSidebar = () => setSidebarOpen(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  const themeIcon = isDark ? <Sun size={16} /> : <Moon size={16} />;

  const activeGroup = MEMBER_NAV_GROUPS.find((group) => group.items.some((item) => item.id === activePage));

  const renderActivePage = () => {
    switch (activePage) {
      case "overview":
        return <MemberOverviewView overview={overview} error={error} />;
      case "profile":
        return <MemberProfile profile={overview?.profile} />;
      case "membership":
        return <MemberMembership token={token} />;
      case "id-card":
        return <MemberIDCard token={token} />;
      case "kyc-documents":
        return <MemberKYCDocuments token={token} />;
      case "bank-details":
        return <MemberBankDetails token={token} />;
      case "payment-history":
      case "receipts":
        return <MemberPayments activeTab={activePage} token={token} />;
      case "make-donation":
      case "raise-donation-request":
      case "my-donation-requests":
      case "active-donation-campaigns":
      case "donation-progress":
        return <MemberDonations activeTab={activePage} token={token} />;
      case "beti-yojana":
      case "shaadi-yojana":
        return <MemberYojana scheme={activePage === "beti-yojana" ? ("BETI_PADHAO" as const) : ("SHAADI" as const)} token={token} />;
      case "my-applications":
        return <MemberApplications token={token} />;
      case "my-claim-his":
        return <MemberClaims his pageName="My Claim" token={token} />;
      case "death-claim":
        return <MemberDeathClaim token={token} />;
      case "claim-history":
        return <MemberClaimHistory token={token} />;
      case "notifications":
        return <MemberNotifications token={token} />;
      case "announcements":
        return <MemberAnnouncements token={token} />;
      case "complaints":
        return <MemberComplaints token={token} />;
      case "contact":
        return <MemberContact token={token} />;
      case "appearance":
        return <MemberAppearance onToggle={toggleTheme} isDark={isDark} />;
      case "change-password":
        return <MemberChangePassword token={token} />;
      case "security":
        return <MemberSecurity token={token} />;
      default:
        return <MemberOverviewView overview={overview} error={error} />;
    }
  };

  return (
    <div className={`member-dashboard ${isDark ? "dark" : "light"}`}>
      <header className="member-header">
        <div className="member-header-left">
          <button
            className="member-menu-btn"
            aria-label="Open navigation"
            aria-controls="member-portal-sidebar"
            aria-expanded={sidebarOpen}
            onClick={toggleSidebar}
          >
            <Menu size={20} />
          </button>
          <div className="member-brand">
            <div className="member-brand-icon">
              <FoundationLogo size={24} />
            </div>
            <div className="member-brand-text">
              <div className="member-brand-name">GHHF Member Portal</div>
              <div className="member-brand-subtitle">Githanii Helping Hands Foundation</div>
            </div>
          </div>
        </div>
        <div className="member-header-right">
          <button className="member-theme-toggle" onClick={toggleTheme} aria-label={isDark ? "Light mode" : "Dark mode"}>
            {themeIcon}
          </button>
          <div className="member-user-profile">
            <div className="member-user-info">
              <div className="member-user-name">{session.user.full_name}</div>
              <div className="member-user-role">Member · {session.user.role_code}</div>
            </div>
            <button className="member-signout-btn" onClick={onLogout}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="member-body">
        <aside id="member-portal-sidebar" className={`member-sidebar ${sidebarOpen ? "open" : ""}`}>
          <div className="member-sidebar-header">
            <div className="member-sidebar-brand">
              <FoundationLogo size={20} />
              <span>GHHF Member</span>
            </div>
            <button className="member-sidebar-close" aria-label="Close navigation" onClick={closeSidebar}>
              <X size={20} />
            </button>
          </div>
          <nav className="member-sidebar-nav">
            {MEMBER_NAV_GROUPS.map((group) => (
              <div key={group.label} className="member-sidebar-group">
                <div className="member-sidebar-group-label">{group.label}</div>
                <ul className="member-sidebar-items">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <button
                        className={`member-sidebar-item ${activePage === item.id ? "active" : ""}`}
                        onClick={() => {
                          setActivePage(item.id);
                          closeSidebar();
                        }}
                      >
                        <item.icon size={16} />
                        <span>{item.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="member-sidebar-footer">
            <button className="member-sidebar-signout" onClick={onLogout}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </aside>

        <main className={`member-main ${sidebarOpen ? "shifted" : ""}`}>{renderActivePage()}</main>
      </div>
    </div>
  );
}

function MemberOverviewView({ overview, error }: { overview: MemberOverview | null; error: string }) {
  if (error) return <p role="alert" className="member-error">{error}</p>;
  if (!overview) return <p role="status" className="member-loading">Loading member overview…</p>;

  return (
    <div className="member-page">
      <header className="member-page-header member-overview-welcome">
        <div className="welcome-content">
          <div className="welcome-avatar">
            <FoundationLogo size={48} />
          </div>
          <div className="welcome-text">
            <h1>Welcome back, {overview.profile.full_name}</h1>
            <p>Here is your membership summary for today.</p>
          </div>
        </div>
        <AnimatedCommunityScene />
      </header>

      <section className="member-section">
        <h2>Membership Summary</h2>
        <div className="member-stats-grid">
          <div className="member-stat-card">
            <div className="member-stat-value">{overview.membership.number}</div>
            <div className="member-stat-label">Membership ID</div>
          </div>
          <div className="member-stat-card">
            <div className="member-stat-value">{overview.membership.status}</div>
            <div className="member-stat-label">Membership Status</div>
          </div>
          <div className="member-stat-card">
            <div className="member-stat-value">{overview.stats.donations_approved}</div>
            <div className="member-stat-label">Approved Donations</div>
          </div>
          <div className="member-stat-card">
            <div className="member-stat-value">{overview.stats.pending_applications}</div>
            <div className="member-stat-label">Pending Applications</div>
          </div>
          <div className="member-stat-card">
            <div className="member-stat-value">{overview.stats.active_donation_requests}</div>
            <div className="member-stat-label">Active Donation Requests</div>
          </div>
        </div>
      </section>

      <section className="member-section">
        <h2>Foundation Schemes</h2>
        <div className="member-scheme-grid">
          {overview.schemes.map((scheme) => (
            <div key={scheme.id} className="member-scheme-card">
              <div className="member-scheme-header">
                <h3>{scheme.name}</h3>
                <span className={`member-scheme-badge status-${scheme.status}`}>{scheme.status}</span>
              </div>
              <p className="member-scheme-desc">{scheme.description}</p>
              <p className="member-scheme-eligibility">{scheme.eligibility}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="member-section">
        <h2>Recent Activity</h2>
        {overview.recentActivity.length ? (
          <div className="member-activity-list">
            {overview.recentActivity.map((item) => (
              <div key={item.id} className="member-activity-item">
                <div className="member-activity-info">
                  <div className="member-activity-title">{item.title}</div>
                  <div className="member-activity-meta">{item.type} · {new Date(item.date).toLocaleDateString("en-IN")}</div>
                </div>
                <span className={`member-activity-status status-${item.status}`}>{item.status}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="member-empty">No recent activity.</p>
        )}
      </section>

      {overview.announcements && overview.announcements.length > 0 && (
        <section className="member-section">
          <h2>Foundation Announcements</h2>
          <div className="member-announcement-list">
            {overview.announcements.map((ann) => (
              <div key={ann.id} className="member-announcement-item">
                <div className="member-announcement-info">
                  <div className="member-announcement-title">{ann.title}</div>
                  <div className="member-announcement-meta">{new Date(ann.date).toLocaleDateString("en-IN")}</div>
                </div>
                <p className="member-announcement-content">{ann.content}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function MemberProfile({ profile }: { profile?: MemberOverview["profile"] }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>My Profile</h1>
        <p>Your personal profile and membership details.</p>
      </header>
      <section className="member-section">
        {profile ? <dl className="member-profile-dl">
          <dt>Name</dt><dd>{profile.full_name}</dd>
          <dt>Email</dt><dd>{profile.email}</dd>
          <dt>Mobile</dt><dd>{profile.phone || "Not provided"}</dd>
          <dt>Residential address</dt><dd>{profile.address || "Not provided"}</dd>
          <dt>Date of birth</dt><dd>{profile.date_of_birth || "Not provided"}</dd>
        </dl> : <p className="member-empty">Member profile is unavailable.</p>}
      </section>
    </div>
  );
}

function MemberMembership({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>My Membership</h1>
        <p>Your membership identification and status.</p>
      </header>
      <section className="member-section">
        <IdentityCardWorkspace token={token} />
      </section>
    </div>
  );
}

function MemberIDCard({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Membership ID Card</h1>
        <p>Your official membership identification card.</p>
      </header>
      <section className="member-section">
        <IdentityCardWorkspace token={token} />
      </section>
    </div>
  );
}

function MemberKYCDocuments({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>KYC Documents</h1>
        <p>Your KYC verification documents and status.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">KYC document management will appear here.</p>
      </section>
    </div>
  );
}

function MemberBankDetails({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Bank Details</h1>
        <p>Your authorized bank information.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Bank details will appear here.</p>
      </section>
    </div>
  );
}

function MemberPayments({ activeTab = "payment-history", token }: { activeTab?: string; token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>{activeTab === "receipts" ? "My Receipts" : "My Payment History"}</h1>
        <p>Your payment and contribution records.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Payment records will appear here.</p>
      </section>
    </div>
  );
}

function MemberDonations({ activeTab = "make-donation", token }: { activeTab?: string; token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>{activeTab === "make-donation" ? "Make a Donation" : activeTab.replace(/-/g, " ").replace(/\b\w/g, l => l.toUpperCase())}</h1>
        <p>Your donation records and fundraising requests.</p>
      </header>
      <section className="member-section">
        <Master17Broadcast key={activeTab} name={({ "make-donation":"Raise Donation Request", "raise-donation-request":"Raise Donation Request", "my-donation-requests":"My Donation Requests", "active-donation-campaigns":"Active Donation Campaigns", "donation-progress":"Campaign Progress" } as Record<string,string>)[activeTab]} token={token} role="MEMBER" />
      </section>
    </div>
  );
}

function MemberYojana({ scheme, token }: { scheme: "BETI_PADHAO" | "SHAADI"; token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>{scheme === "BETI_PADHAO" ? "Beti Yojana" : "Shaadi Yojana"}</h1>
        <p>Foundation benefit scheme application.</p>
      </header>
      <section className="member-section">
        <YojanaSchemePage key={scheme} scheme={scheme} token={token} />
      </section>
    </div>
  );
}

function MemberApplications({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>My Applications</h1>
        <p>Your Foundation scheme applications.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Scheme applications will appear here.</p>
      </section>
    </div>
  );
}

function MemberClaims({ his = false, pageName, token }: { his?: boolean; pageName: string; token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>{pageName}</h1>
        <p>Benefit claim management.</p>
      </header>
      <section className="member-section">
        <BenefitWorkspace token={token} his={his} pageName={pageName} roleCode="MEMBER"/>
      </section>
    </div>
  );
}

function MemberDeathClaim({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Death Claim</h1>
        <p>Death benefit claim application.</p>
      </header>
      <section className="member-section">
        <DeathClaimWorkspace key="death-claim" token={token} />
      </section>
    </div>
  );
}

function MemberClaimHistory({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Claim History</h1>
        <p>Your claim submission history.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Claim history will appear here.</p>
      </section>
    </div>
  );
}

function MemberNotifications({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Notifications</h1>
        <p>Your notifications and announcements.</p>
      </header>
      <section className="member-section">
        <NotificationCenter token={token} userId={""} close={() => {}} resolveDestination={(d) => d} />
      </section>
    </div>
  );
}

function MemberAnnouncements({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Announcements</h1>
        <p>Foundation announcements for members.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Announcements will appear here.</p>
      </section>
    </div>
  );
}

function MemberComplaints({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Complaints</h1>
        <p>Submit and track your complaints.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Complaint management will appear here.</p>
      </section>
    </div>
  );
}

function MemberContact({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Contact Foundation</h1>
        <p>Official Foundation contact information.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Contact details will appear here.</p>
      </section>
    </div>
  );
}

function MemberAppearance({ onToggle, isDark }: { onToggle: () => void; isDark: boolean }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Appearance</h1>
        <p>Choose your preferred theme.</p>
      </header>
      <section className="member-section">
        <button type="button" className="member-theme-toggle-btn" onClick={onToggle}>
          {isDark ? "Forest Green Light" : "Heritage Dark"}
        </button>
      </section>
    </div>
  );
}

function MemberChangePassword({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Change Password</h1>
        <p>Update your account password.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Password change form will appear here.</p>
      </section>
    </div>
  );
}

function MemberSecurity({ token }: { token: string }) {
  return (
    <div className="member-page">
      <header className="member-page-header">
        <h1>Security</h1>
        <p>Account security settings.</p>
      </header>
      <section className="member-section">
        <p className="member-empty">Security settings will appear here.</p>
      </section>
    </div>
  );
}

export default MemberDashboard;
