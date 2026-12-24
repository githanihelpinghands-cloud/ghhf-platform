import SubAdminPortal from "./SubAdminPortal";
import SubAdminManagement from "./SubAdminManagement";
import AdminLogin from "./AdminLogin";
import AdminSidebar,{adminGroup} from "./AdminSidebar";
import FoundationLogo from "./FoundationLogo";
import { IdentityCardManagement } from "./IdentityCards";
import EmployeeManagement from "./EmployeeManagement";
import NotificationCenter from "./NotificationCenter";
import {qaFixtureControl,setQaFixtureVisibility,showQaFixtures,subscribeQaFixtures} from "./qaCampaignPresentation";
import {installQaNavigationTrace,exportQaNavigationTrace,traceSuppression,withNavigationTrace} from "./qaNavigationTrace";
import {clearDonationIntent,dashboardLoginDestination,qaCampaignPopupControl,setCampaignPresentationSuppressed,isQaPopupSuppressionKey,readQaPopupSuppression,writeQaPopupSuppression} from "./campaignPopupQueue";
import Master0607 from "./Master0607";
import AdminProfile from "./AdminProfile";
import AgentManagementProfile from "./AgentManagementProfile";
import {Overlay} from "./Overlay";
import Master05 from "./Master05";
import Financial from "./Financial";
import AdminWorkspace from "./AdminWorkspace";
import CmsMediaManagement from "./CmsMediaManagement";
import BenefitWorkspace, {yojanaPages} from "./BenefitWorkspace";
import AdminYojanaWorkspace from "./AdminYojanaWorkspace";
import DeathClaimWorkspace from "./DeathClaimWorkspace";
import AdminAgentWithdrawal from "./AdminAgentWithdrawal";
import AgentDashboard from "./AgentDashboard";
import AgentErrorBoundary from "./AgentErrorBoundary";
import AdminFinancialConfig from "./AdminFinancialConfig";
import AdminCommandCenter from "./AdminCommandCenter";
import AgentLogin, { AgentSession } from "./AgentLogin";
import SubAgentDashboard from "./SubAgentDashboard";
import SubAgentLogin, { SubAgentSession } from "./SubAgentLogin";
import EmployeeLogin, { EmployeeSession } from "./EmployeeLogin";
import EmployeeDashboard from "./EmployeeDashboard";
import MemberLogin, { MemberSession } from "./MemberLogin";
import MemberDashboard from "./MemberDashboard";
import { AGENT_TOKEN_KEY, SUBAGENT_TOKEN_KEY, EMPLOYEE_TOKEN_KEY, MEMBER_TOKEN_KEY } from "./api";
import {CAMPAIGN_DETAILS_PATH, DonationCampaignDetails, DonationCampaignPopup, Master17Broadcast} from "./Master17Broadcast";
import React, {
  useState, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore
} from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter, Routes, Route, Navigate,
  NavLink, useLocation, useNavigate
} from "react-router-dom";
import {
  HeartHandshake, LayoutDashboard, Users,
  Wallet, Activity, Globe, Settings,
  ChevronDown, ChevronRight, ArrowUpRight,
  ArrowRight, Search, Sun, Moon, Bell,
  ShieldCheck, LogOut, MapPin, Layers,
  CalendarDays, FileText, UserRound,
  Building2, CheckCircle2, AlertCircle,
  LockKeyhole, Eye, EyeOff, Menu, X,
  RefreshCw, Database, Clock, Command,
  SlidersHorizontal, ChevronLeft,
  ArrowDownUp, ExternalLink
} from "lucide-react";
import {RegistrationReview} from "./RegistrationReview";
import { navigation, slug, adminRoute, subAdminPaths, websitePages } from "./navigation";
import "./styles.css";
import "./CmsWorkspace.css";
import "./AdminExecutive.css";

const API = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api";

type User = {
  id: string;
  full_name: string;
  email: string;
  role_code: string;
};

type Session = {
  token: string;
  user: User;
};

type Theme = "light" | "dark";

type RecordRow = Record<string, unknown>;

const pages = navigation.flatMap(group =>
  group.pages.map(page => ({
    name: page,
    path: adminRoute(page)
  }))
);

const workspaces = navigation.map(({group, pages}) => ({name: group, items: pages}));

const routeFor = (name: string) =>
  pages.find(p => slug(p.name) === slug(name))?.path
  || "/admin/overview";

const hasPage = (name: string) =>
  pages.some(p => slug(p.name) === slug(name));

async function api(
  path: string,
  token = "",
  options: RequestInit = {}
) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? {
        Authorization: `Bearer ${token}`
      } : {})
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Request failed");
  }

  return data;
}

function Brand() {
  return <div className="brand">
    <div className="brand-mark">
      <FoundationLogo size={42}/>
    </div>
    <div className="brand-name">
      <strong>GHHF</strong>
      <span>GITHANII HELPING HANDS FOUNDATION</span>
    </div>
  </div>;
}

function IconButton({
  label, children, onClick
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return <button
    className="icon-button"
    aria-label={label}
    title={label}
    onClick={onClick}
    type="button"
  >{children}</button>;
}

function Panel({
  title, subtitle, action, children,
  className = ""
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return <section className={"panel " + className}>
    <header className="panel-header">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
    {children}
  </section>;
}

function Login({onLogin,theme,toggle}:{
  onLogin:(session:Session)=>void;theme:Theme;toggle:()=>void;
}){
  return <AdminLogin theme={theme} toggle={toggle} authenticate={async(email,password)=>{
    const result=await api("/auth/login","",{method:"POST",body:JSON.stringify({email,password})});
    onLogin({token:result.token,user:result.user});
  }}/>;
}

function SearchDialog({
  close
}: {
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const results = pages.filter(p =>
    p.name.toLowerCase().includes(query.toLowerCase())
  );

  return <Overlay label="Search modules" kind="modal" editable={false} onClose={close}>
    <section
      className="search-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Search modules"
      onClick={e => e.stopPropagation()}
    >
      <div className="search-field">
        <Search size={22}/>
        <input
          ref={input}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Find any GHHF module..."
          onKeyDown={e => {
            if (e.key === "Enter" && results.length) {
              withNavigationTrace({component:"Module search",reason:"Enter in module search",explicitClick:false},()=>navigate(results[0].path));
              close();
            }
          }}
        />
        <IconButton label="Close search" onClick={close}>
          <X size={18}/>
        </IconButton>
      </div>

      <div className="search-results">
        <span className="eyebrow muted">
          {results.length} MODULES
        </span>
        {results.map(p =>
          <button key={p.path} onClick={event => {
            withNavigationTrace({component:"Module search",reason:"Selected module search result",explicitClick:event.nativeEvent.isTrusted},()=>navigate(p.path));
            close();
          }}>
            <Layers size={17}/>
            <span>{p.name}</span>
            <ArrowUpRight size={15}/>
          </button>
        )}
        {!results.length && <p>No matching modules.</p>}
      </div>

      <div className="search-footer">
        Enter to open first result · Esc to close
      </div>
    </section>
  </Overlay>;
}

function Header({
  session, theme, toggle, logout, drawer, openDrawer
}: {
  session: Session;
  theme: Theme;
  toggle: () => void;
  logout: () => void;
  drawer:boolean;
  openDrawer:()=>void;
}) {
  const location=useLocation();
  const [search,setSearch]=useState(false);
  const [notifications, setNotifications] = useState(false);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = await api("/notification-center?unread=true&pageSize=1",session.token);
        if (active) setUnread(result.unread ?? 0);
      } catch { /* Keep the last successful count during temporary connection failures. */ }
    }
    void refresh();
    const timer = window.setInterval(refresh,30_000);
    return () => {active=false; window.clearInterval(timer);};
  },[session.token,notifications]);
  const [profile, setProfile] = useState(false);

  useEffect(() => {
    setProfile(false);
    setNotifications(false);
  }, [location.pathname]);

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if(document.querySelector("dialog[open]"))return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(v => !v);
      }

      if (e.key === "Escape") {
        setSearch(false);
        setProfile(false);
        setNotifications(false);
      }
    }

    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  const group=adminGroup(location.pathname);
  const title=pages.find(page=>page.path===location.pathname)?.name;
  return <>
    <header className="topbar admin-topbar">
      <button type="button" className="icon-button admin-drawer-toggle" aria-label="Open navigation"
        aria-expanded={drawer} onClick={openDrawer}><Menu size={20}/></button>
      <div className="admin-header-context">
        <div className="breadcrumbs"><span>Administration</span><ChevronRight size={13}/><strong>{group??"Workspace"}</strong></div>
        {title&&title!=="Overview"&&<span className="admin-current-page">{title}</span>}
      </div>
      <div className="header-tools">
        <IconButton label="Search modules (Ctrl+K)" onClick={() => setSearch(true)}>
          <Search size={20}/>
        </IconButton>

        <IconButton label="Change theme" onClick={toggle}>
          {theme === "light" ? <Moon size={19}/> : <Sun size={19}/>}
        </IconButton>

        <div className="popover-anchor">
          <IconButton label={"Notifications (" + unread + " unread)"} onClick={() => {
            setNotifications(!notifications);
            setProfile(false);
          }}>
            <Bell size={19}/>{unread>0&&<span className="admin-unread-count">{unread}</span>}
          </IconButton>
          {notifications&&<NotificationCenter token={session.token} userId={session.user.id} close={()=>setNotifications(false)}/>}
        </div>

        <div className="popover-anchor">
          <button className="avatar" aria-label="Account menu" onClick={() => {
            setProfile(!profile);
            setNotifications(false);
          }}>
            {session.user.full_name.charAt(0).toUpperCase()}
          </button>

          {profile && <div className="small-popover">
            <h3>{session.user.full_name}</h3>
            <p>{session.user.email}</p>
            <span className="role-label">{session.user.role_code}</span>
            <button className="secondary logout" onClick={logout}>
              <LogOut size={16}/> Sign out
            </button>
          </div>}
        </div>
      </div>
    </header>

    {search && <SearchDialog close={() => setSearch(false)}/>}
  </>;
}

function LinkAction({
  name, children
}: {
  name: string;
  children: React.ReactNode;
}) {
  if (!hasPage(name)) return null;

  return <NavLink className="text-link" to={routeFor(name)}>
    {children}<ArrowUpRight size={14}/>
  </NavLink>;
}

function GeographicWorkspace() {
  return <Panel
    title="Geographic coverage"
    subtitle="Area distribution and field network"
    className="geo-panel"
    action={<LinkAction name="Area Management">Explore areas</LinkAction>}
  >
    <div className="geo-canvas">
      <svg viewBox="0 0 600 290" aria-hidden="true">
        <defs>
          <pattern id="map-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" fill="none" stroke="currentColor" opacity=".08"/>
          </pattern>
        </defs>
        <rect width="600" height="290" fill="url(#map-grid)"/>
        {[0,1,2,3,4,5].map(i =>
          <path key={i}
            d={`M-20 ${30+i*49} C140 ${-40+i*60}, 300 ${110+i*30}, 630 ${15+i*55}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            opacity=".12"
          />
        )}
        <circle cx="300" cy="145" r="105" fill="none" stroke="currentColor" opacity=".12"/>
        <circle cx="300" cy="145" r="72" fill="none" stroke="currentColor" opacity=".12"/>
      </svg>
      <div className="geo-message">
        <div className="geo-icon"><MapPin size={32}/></div>
        <strong>Area coverage workspace</strong>
        <p>Geographic records will appear here when the area module is connected.</p>
        <NavLink className="secondary" to={routeFor("Area Management")}>
          Area management <ArrowRight size={15}/>
        </NavLink>
      </div>
    </div>
    <div className="geo-footer">
      <span><span className="legend-dot"/> Coverage data unavailable</span>
      <span>No simulated locations</span>
    </div>
  </Panel>;
}

function FinancialWorkspace() {
  const finance = [
    ["Collections", "All Collections"],
    ["Donations", "Donations"],
    ["Agent fund", "Agent Fund"],
    ["Withdrawals", "Agent Withdrawal"]
  ];

  return <Panel
    title="Financial intelligence"
    subtitle="Foundation funds and cash operations"
    className="finance-panel"
    action={<Wallet size={21}/>}
  >
    <div className="finance-balance">
      <span>FINANCIAL OVERVIEW</span>
      <strong>₹ —</strong>
      <small>Financial data integration pending</small>
    </div>

    <div className="finance-grid">
      {finance.map(([label, page]) =>
        <NavLink key={label} to={routeFor(page)}>
          <span>{label}<ArrowUpRight size={13}/></span>
          <strong>₹ —</strong>
        </NavLink>
      )}
    </div>

    <div className="finance-bottom">
      <LockKeyhole size={15}/>
      No financial activation performed
    </div>
  </Panel>;
}

function ActionCenter() {
  const actions = [
    ["User verification", "Unverified Users", Users],
    ["KYC review", "KYC Documents", ShieldCheck],
    ["Collection review", "Pending Collections", Wallet],
    ["HIS Claim", "His Claim", FileText],
    ["Death Claim", "Death Claim", HeartHandshake],
    ["Complaints", "Complaints / Solutions", AlertCircle],
    ["Event bookings", "Seat Booked", CalendarDays]
  ] as const;

  return <Panel
    title="Action center"
    subtitle="Administrative review workspaces"
    className="action-panel"
  >
    <div className="action-list">
      {actions.filter(([,page]) => hasPage(page)).map(([label,page,Icon]) =>
        <NavLink key={page} to={routeFor(page)}>
          <div className="action-icon"><Icon size={18}/></div>
          <div>
            <strong>{label}</strong>
            <small>Open workspace</small>
          </div>
          <ChevronRight size={17}/>
        </NavLink>
      )}
    </div>
    <div className="action-note">
      Pending counts require module integration.
    </div>
  </Panel>;
}

function Timeline() {
  const steps = [
    ["Registration", "Unverified Users", Users],
    ["Verification", "KYC Documents", ShieldCheck],
    ["Collections", "All Collections", Wallet],
    ["Events", "Upcoming Events", CalendarDays],
    ["Activity", "All Activity", Activity]
  ] as const;

  return <Panel
    title="Operational workflow"
    subtitle="Navigate the foundation's operational lifecycle"
    className="timeline-panel"
    action={<LinkAction name="All Activity">Activity records</LinkAction>}
  >
    <div className="timeline">
      {steps.filter(([,page]) => hasPage(page)).map(([label,page,Icon]) =>
        <NavLink key={page} to={routeFor(page)}>
          <div className="timeline-icon"><Icon size={21}/></div>
          <strong>{label}</strong>
          <small>Open module</small>
        </NavLink>
      )}
    </div>
    <div className="timeline-note">
      <Clock size={15}/>
      Live chronological activity will be connected through the activity API.
    </div>
  </Panel>;
}

function PeopleAnalytics({
  data
}: {
  data: Record<string, number> | null;
}) {
  const categories = [
    ["Members", "members", "#3978e8"],
    ["Agents", "agents", "#0ca789"],
    ["Sub-agents", "sub_agents", "#a78bfa"],
    ["Employees", "employees", "#e9aa47"]
  ] as const;

  const total = categories.reduce((sum, [,key]) =>
    sum + Number(data?.[key] || 0), 0
  );

  let offset = 0;

  const segments = categories.map(([label,key,color]) => {
    const count = Number(data?.[key] || 0);
    const length = total ? count / total * 100 : 0;
    const start = offset;
    offset += length;
    return {label, count, color, length, start};
  });

  const [selected, setSelected] = useState("");

  const current = segments.find(s => s.label === selected);

  return <Panel
    title="People distribution"
    subtitle="Current registered role counts"
    className="people-panel"
  >
    <div className="people-chart">
      <div className="donut">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="46"
            fill="none" stroke="var(--line)" strokeWidth="15"/>
          {segments.map(s => <circle
            key={s.label}
            cx="60" cy="60" r="46"
            fill="none"
            stroke={s.color}
            strokeWidth={selected === s.label ? 19 : 15}
            pathLength="100"
            strokeDasharray={`${s.length} ${100-s.length}`}
            strokeDashoffset={-s.start}
            transform="rotate(-90 60 60)"
            opacity={!selected || selected === s.label ? 1 : .25}
          />)}
        </svg>
        <div className="donut-center">
          <strong>{data ? current?.count ?? total : "—"}</strong>
          <small>{selected || "People"}</small>
        </div>
      </div>

      <div className="chart-legend">
        {segments.map(s =>
          <button
            key={s.label}
            onClick={() => setSelected(selected === s.label ? "" : s.label)}
            aria-pressed={selected === s.label}
          >
            <i style={{background: s.color}}/>
            <span>{s.label}</span>
            <strong>{data ? s.count : "—"}</strong>
          </button>
        )}
      </div>
    </div>
  </Panel>;
}

function Overview({
  session, health
}: {
  session: Session;
  health: string;
}) {
  const [data, setData] =
    useState<Record<string, number> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    api("/admin/overview", session.token)
      .then(result => {
        if (active) setData(result);
      })
      .catch(e => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {active = false;};
  }, [session.token, refresh]);

  const stats = [
    ["Total users", "total_users", Users],
    ["Members", "members", UserRound],
    ["Agents", "agents", ShieldCheck],
    ["Employees", "employees", Building2],
    ["Sub-agents", "sub_agents", Users],
    ["Active users", "active_users", Activity]
  ] as const;

    return <div className="page-enter">
    <div className="mission-heading">
      <div>
        <span className="eyebrow muted">FOUNDATION OPERATIONS</span>
        <h1>Executive Mission Control</h1>
        <p>Welcome, {session.user.full_name}. Here is your organization overview.</p>
      </div>
      <div className="heading-tools">
        <div className="date-display">
          <CalendarDays size={17}/>
          {new Intl.DateTimeFormat("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
          }).format(new Date())}
        </div>
        <button
          className="secondary"
          disabled={loading}
          onClick={() => setRefresh(v => v + 1)}
        >
          <RefreshCw size={16} className={loading ? "spin" : ""}/>
          Refresh
        </button>
      </div>
    </div>
    {error && <div className="error" role="alert">
      <AlertCircle size={18}/> {error}
    </div>}
    <section className="metric-strip">
      {stats.map(([label,key,Icon]) =>
        <div className="metric" key={key}>
          <div className="metric-label"><Icon size={17}/>{label}</div>
          <strong>
            {loading && !data ? "…" :
              data?.[key] == null ? "—" :
              Number(data[key]).toLocaleString("en-IN")}
          </strong>
          <small>{error ? "Data refresh failed" : data ? "Database metric" : "Awaiting data"}</small>
        </div>
      )}
    </section>
    <div className="mission-grid">
      <GeographicWorkspace/>
      <FinancialWorkspace/>
      <ActionCenter/>
      <Timeline/>
      <PeopleAnalytics data={data}/>

      <Panel
        title="System status"
        subtitle="Local service connectivity"
        className="system-panel"
      >
        <div className="system-row">
          <Database size={18}/>
          <span>API connectivity</span>
          <strong>{health}</strong>
        </div>
        <div className="system-row">
          <ShieldCheck size={18}/>
          <span>Current access</span>
          <strong>{session.user.role_code}</strong>
        </div>
        <div className="system-row">
          <Layers size={18}/>
          <span>Registered modules</span>
          <strong>{pages.length}</strong>
        </div>
      </Panel>
    </div>
  </div>;
}

function Directory({
  token, endpoint, title
}: {
  token: string;
  endpoint: string;
  title: string;
}) {
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sort, setSort] = useState("");
  const [ascending, setAscending] = useState(true);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<RecordRow | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    api(endpoint, token)
      .then(result => {
        const list = Array.isArray(result) ? result :
          result.rows || result.data || result.items ||
          result.designations || result.features;

        if (!Array.isArray(list)) {
          throw new Error("Unexpected API response format");
        }

        if (active) setRows(list);
      })
      .catch(e => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {active = false;};
  }, [endpoint, token, refresh]);

  const columns = useMemo(() =>
    [...new Set(rows.flatMap(row => Object.keys(row)))],
    [rows]
  );

  const filtered = useMemo(() => {
    const result = rows.filter(row =>
      Object.values(row).some(value =>
        String(value).toLowerCase().includes(query.toLowerCase())
      )
    );

    if (sort) result.sort((a,b) =>
      String(a[sort] ?? "").localeCompare(
        String(b[sort] ?? ""),
        undefined,
        {numeric: true}
      ) * (ascending ? 1 : -1)
    );

    return result;
  }, [rows,query,sort,ascending]);

  const pageSize = 12;
  const maxPage = Math.max(0, Math.ceil(filtered.length / pageSize)-1);
  const currentPage = Math.min(page,maxPage);

  return <Panel
    title={title}
    subtitle="Database-backed records"
    action={<button className="secondary" onClick={() => setRefresh(v => v+1)}>
      <RefreshCw size={16}/> Refresh
    </button>}
  >
    <div className="table-toolbar">
      <div className="table-search">
        <Search size={17}/>
        <input
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search records..."
        />
      </div>
      <span>{filtered.length} records</span>
    </div>

    {error && <div className="error">{error}</div>}

    <div className="table-scroll">
      <table>
        <thead><tr>
          {columns.map(column =>
            <th key={column}>
              <button onClick={() => {
                setAscending(sort === column ? !ascending : true);
                setSort(column);
              }}>
                {column.replace(/_/g," ")}<ArrowDownUp size={13}/>
              </button>
            </th>
          )}
          <th>Details</th>
        </tr></thead>

        <tbody>
          {filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize)
            .map((row,i) =>
              <tr key={String(row.id || row.code || i)}>
                {columns.map(column =>
                  <td key={column}>
                    {typeof row[column] === "boolean" ?
                      <span className={"boolean " + (row[column] ? "yes" : "")}>
                        {row[column] ? "Yes" : "No"}
                      </span> :
                      String(row[column] ?? "—")}
                  </td>
                )}
                <td><button className="secondary" onClick={() => setSelected(row)}>
                  View <ExternalLink size={13}/>
                </button></td>
              </tr>
            )}
        </tbody>
      </table>
      {!filtered.length && <div className="empty-state">
        {loading ? "Loading records..." : error ? "Records unavailable" : "No matching records"}
      </div>}
    </div>

    <div className="pagination">
      <span>Page {currentPage+1} of {maxPage+1}</span>
      <div>
        <button className="secondary" disabled={currentPage===0}
          onClick={() => setPage(currentPage-1)}>
          <ChevronLeft size={16}/> Previous
        </button>
        <button className="secondary" disabled={currentPage>=maxPage}
          onClick={() => setPage(currentPage+1)}>
          Next <ChevronRight size={16}/>
        </button>
      </div>
    </div>

    {selected && <Overlay label="Record details" editable={false} onClose={() => setSelected(null)}>
      <aside className="drawer" onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label="Record details">
        <header>
          <div><span className="eyebrow muted">RECORD INSPECTOR</span><h2>Record details</h2></div>
          <IconButton label="Close details" onClick={() => setSelected(null)}><X/></IconButton>
        </header>
        {Object.entries(selected).map(([key,value]) =>
          <div className="detail-field" key={key}>
            <span>{key.replace(/_/g," ")}</span>
            <strong>{String(value ?? "—")}</strong>
          </div>
        )}
        <p className="muted">Read-only record inspector.</p>
      </aside>
    </Overlay>}
  </Panel>;
}

function ModulePage({name, token, adminId
}: { adminId:string;
  name: string;
  token: string;
}) {
  const workspace = workspaces.find(w =>
    w.items.some(item => slug(item) === slug(name))
  );

  const isCms=websitePages.includes(name);
  const endpoint = name === "Employee Designations" ? "/admin/designations" : null;
  const broadcastPage=name==="Broadcasts"||[
    "Broadcast Overview","Raise Donation Request","Pending Donation Requests","All Donation Requests",
    "Donation Overview","Donation Progress","Donation Reports","Audience Management",
    "Approved Donation Requests","Rejected Donation Requests","Active Donation Campaigns",
    "Completed Campaigns","Message Templates","Popup Management","Broadcast Schedule",
    "Broadcast History","Broadcast Settings","Broadcast Provider Configuration"
  ].includes(name);

  return <div className={isCms?"cms-workspace":"page-enter"}>
    <div className="module-heading">
      <div>
        <span className="eyebrow muted">
          {workspace?.name || "ADMINISTRATION"} WORKSPACE
        </span>
        <h1>{name}</h1>
        <p>GITHANII HELPING HANDS FOUNDATION</p>
      </div>
      {isCms?(name!=="Website Command Center"&&<NavLink className="cms-breadcrumb-link" to={routeFor("Website Command Center")}>Website Command Center</NavLink>):
        <NavLink className="secondary" to={routeFor("Overview")}><LayoutDashboard size={17}/> Mission Control</NavLink>}
    </div>


    {name==="Unverified Users"&&<RegistrationReview token={token} kind="MEMBERSHIP"/>}
    {name==="Agent Management"&&<NavLink className="secondary" to={routeFor("Pending Agent Applications")}>Pending Agent Applications</NavLink>}
    {name==="Pending Agent Applications"?<RegistrationReview token={token} kind="AGENT"/>:Object.hasOwn(subAdminPaths,name) ? <SubAdminManagement key={name} token={token} section={name}/> : name === "Identity Card Management" ? <IdentityCardManagement token={token}/> : broadcastPage ?
      <Master17Broadcast key={name} name={name} token={token} role="ADMIN"/> :
      ["Unverified Users","Verified Users","Members","KYC Documents"].includes(name) ?
      <Master05 key={name} name={name} token={token}/> :
      ["Agent Management","Agent Level","Area Management",
       "Employee Management","Employee List","Employee Designations",
       "Employee Report","Permission Management","Permission History"].includes(name) ?
      <><Master0607 key={name} name={name} token={token}/>{name==="Employee Management"&&<EmployeeManagement token={token}/>}</> :
      ["All Collections","Approved Collections","Pending Collections","Rejected Collections",
       "Donations","Print Donation Slip","Donations & Collections","Agent Fund","Collection Reports",
       "Financial Settings","Financial Activation"].includes(name) ?
      <><Financial adminId={adminId} key={name} name={name} token={token}/>{name==="Financial Settings"&&<AdminFinancialConfig key={name+"-policy-drafts"} name={name} token={token}/>}</> :
      (yojanaPages.includes(name)||name==="Yojana Donation") ? <AdminYojanaWorkspace key={name} pageName={name} token={token}/> :
      name==="Death Claim" ? <DeathClaimWorkspace key={name} token={token} mode="admin"/> :
      ["Claim Overview","Pending Claims","Approved Claims","Rejected Claims","Claim History"].includes(name) ? <>
        <AdminWorkspace key={name+"-death"} name="Death Claim" token={token} initialStatus={name==="Pending Claims"?"SUBMITTED":name.endsWith(" Claims")?name.split(" ")[0].toUpperCase():"ALL"}/>
        <BenefitWorkspace key={name+"-his"} his pageName={name} token={token}/>
      </> :
      name==="His Claim" ?
      <BenefitWorkspace key={name} his={name==="His Claim"} token={token}/> :
      name==="Photo Gallery" ? <CmsMediaManagement key={name} kind="gallery" token={token}/> :
      name==="Certifications" ? <CmsMediaManagement key={name} kind="certifications" token={token}/> :
      name==="Agent Withdrawal" ? <AdminAgentWithdrawal key={name} token={token}/> :
      endpoint ?
      <Directory key={endpoint} token={token} endpoint={endpoint} title={name}/>
      :
      <AdminWorkspace key={name} name={name} token={token}/>
    }
  </div>;
}

const qaPopupControl=qaCampaignPopupControl(import.meta.env.MODE,window.location.port,import.meta.env.VITE_GHHF_API_ORIGIN);
if(qaPopupControl){
  const uninstall=installQaNavigationTrace();
  import.meta.hot?.dispose(uninstall);
}

function Dashboard({
  session, theme, toggle, logout, qaPopupMuted, onQaPopupMuted, offerDonations, dismissDonationsOffer
}: {
  session: Session;
  theme: Theme;
  toggle: () => void;
  logout: () => void;
  qaPopupMuted:boolean;
  onQaPopupMuted:(value:boolean)=>void;
  offerDonations:boolean;
  dismissDonationsOffer:()=>void;
}) {
  const [health,setHealth] = useState("Checking");
  const location=useLocation();
  const fixturesVisible=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const workspace=useRef<HTMLElement>(null);
  const scrollPositions=useRef(new Map<string,number>());
  useLayoutEffect(()=>{
    const node=workspace.current;
    if(node)node.scrollTop=scrollPositions.current.get(location.key)??0;
  },[location.key]);
  useEffect(() => {
    let active = true;

    async function check() {
      try {
        await api("/health");
        if (active) setHealth("Online");
      } catch {
        if (active) setHealth("Offline");
      }
    }

    check();
    const timer = window.setInterval(check,30000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return <AdminDashboardShell session={session} theme={theme} toggle={toggle} logout={logout} health={health}>


    <main className="main-workspace" ref={workspace} onScroll={event=>{
      scrollPositions.current.set(location.key,event.currentTarget.scrollTop);
    }}>
      {qaPopupControl&&<div className="m05-toolbar">
        <label className="secondary qa-popup-control">
          <input type="checkbox" checked={qaPopupMuted} onChange={event=>onQaPopupMuted(event.target.checked)}/> Suppress campaign popups for QA acceptance
        </label>
        {qaPopupMuted&&<span role="status">QA popup suppression is active</span>}
        {qaFixtureControl&&<label className="secondary qa-popup-control"><input type="checkbox" checked={fixturesVisible} onChange={event=>setQaFixtureVisibility(event.target.checked)}/> Show verified QA fixtures</label>}
        <button type="button" className="secondary" onClick={exportQaNavigationTrace}>Export QA navigation trace</button>
      </div>}
      {offerDonations&&location.pathname==="/admin/overview"&&<div className="m05-toolbar"><span>The sign-in page was opened with a Donations link.</span>
        <NavLink className="secondary" to="/admin/donations" onClick={dismissDonationsOffer}>Open Donations</NavLink>
        <button className="secondary" type="button" onClick={dismissDonationsOffer}>Dismiss</button>
      </div>}
      {!qaPopupMuted&&<DonationCampaignPopup token={session.token} userId={session.user.id} role={session.user.role_code}/>}
      <Routes>
        <Route path="/admin/sub-admin-management" element={<Navigate to="/admin/sub-admin/profile" replace/>}/>
        <Route path="/admin/profile/:id" element={<AdminProfile key="admin-profile" token={session.token}/>}/>
        <Route path="/admin/agent-profile/:id" element={<AgentManagementProfile key="agent-profile" token={session.token}/>}/>
        <Route path={CAMPAIGN_DETAILS_PATH+"/:id"} element={<DonationCampaignDetails token={session.token} backTo="/admin/overview"/>}/>
        <Route path="/admin/overview"
          element={<Overview session={session} health={health}/>}/>
        <Route path="/admin/finance-dashboard"
          element={<AdminCommandCenter token={session.token}/>}/>
        {pages.filter(p => p.path !== "/admin/overview" && p.path !== "/admin/finance-dashboard").map(p =>
          <Route
            key={p.path}
            path={p.path}
            element={<ModulePage adminId={session.user.id} name={p.name} token={session.token}/>}
          />
        )}
        <Route path="*" element={<Navigate to="/admin/overview" replace/>}/>
      </Routes>
    </main>

    <footer className="app-footer">
      <span><span className={"status-dot "+(health==="Online"?"online":"")}/> API {health}</span>
      <span>Designed & Developed by NEXSTACK</span>
    </footer>
  </AdminDashboardShell>;
}

function AdminDashboardShell({session,theme,toggle,logout,health,children}:{
  session:Session;theme:Theme;toggle:()=>void;logout:()=>void;health:string;children:React.ReactNode;
}){
  const [drawer,setDrawer]=useState(false);
  const {pathname}=useLocation();
  useEffect(()=>setDrawer(false),[pathname]);
  const isCms=websitePages.some(page=>adminRoute(page)===pathname);
  return <div className={"application admin-executive-shell"+(isCms?" admin-cms-shell":"")} data-admin-theme={theme}>
    <AdminSidebar drawer={drawer} close={()=>setDrawer(false)} logout={logout}/>
    <Header session={session} theme={theme} toggle={toggle} logout={logout}
      drawer={drawer} openDrawer={()=>setDrawer(true)}/>
    {children}
  </div>;
}

function App() {
  return <HashRouter>
    <PortalRouter/>
  </HashRouter>;
}

function PortalRouter() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAgentRoute = location.pathname.startsWith("/agent");
  useLayoutEffect(() => {
    const portal = location.pathname.split("/")[1];
    document.title = ({
      agent:"GHHF | Agent Dashboard", "sub-agent":"GHHF | Sub-Agent Dashboard",
      employee:"GHHF | Employee Portal", member:"GHHF | Member Portal",
    } as Record<string,string>)[portal] ?? "GHHF | Administration";
  }, [location.pathname]);

  const [theme,setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem("ghhf-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("ghhf-theme",theme);
    } catch {}
  }, [theme]);
  const toggle = () => setTheme(v => v === "light" ? "dark" : "light");

  // Independent Agent portal session (persisted under its own keys).
  const [agentSession,setAgentSession] = useState<AgentSession | null>(() => {
    try {
      const raw = localStorage.getItem("ghhf_agent_session");
      const token = localStorage.getItem(AGENT_TOKEN_KEY);
      if (!raw || !token) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.token ? parsed : null;
    } catch {
      return null;
    }
  });

  const adminKey="ghhf_admin_tab";
  const [session,setSession] = useState<Session | null>(null);
  const adminRouteActive=location.pathname.startsWith("/admin") || location.pathname==="/";
  const [restoring,setRestoring]=useState(adminRouteActive);
  useEffect(()=>{
    let cancelled=false;
    async function restore(){
      try {
        if(!adminRouteActive || session)return;
        const token=sessionStorage.getItem(adminKey);
        if(!token)return;
        const res=await fetch(API+"/auth/me",{cache:"no-store",headers:{Authorization:"Bearer "+token}});
        const user=res.ok?await res.json():null;
        if(cancelled || sessionStorage.getItem(adminKey)!==token)return;
        if(user?.role_code==="ADMIN" && user.id)setSession({token,user});
        else if(res.ok||res.status===401||res.status===403)sessionStorage.removeItem(adminKey);
      }catch{/* Fail closed on unavailable validation or storage. */}
      finally{if(!cancelled)setRestoring(false);}
    }
    void restore();
    return ()=>{cancelled=true;};
  },[adminRouteActive,session]);
  const [qaPopupMuted,setQaPopupMuted]=useState(false);
  const [offerDonations,setOfferDonations]=useState(false);
  const [selfNotifications,setSelfNotifications]=useState(false);
  const userId=session?.user.id;
  useEffect(()=>{
    if(!qaPopupControl||!userId)return;
    function sync(event:StorageEvent){
      if(!isQaPopupSuppressionKey(event.key,userId!))return;
      const muted=event.newValue==="true";
      setCampaignPresentationSuppressed(muted);traceSuppression(muted);setQaPopupMuted(muted);
    }
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[userId]);

  function agentLogin(next:AgentSession){
    try{localStorage.setItem("ghhf_agent_session",JSON.stringify(next));localStorage.setItem(AGENT_TOKEN_KEY,next.token);}catch{}
    setAgentSession(next);
    navigate("/agent/dashboard");
  }
  function agentLogout(){
    if(agentSession) void api("/auth/logout",agentSession.token,{method:"POST"}).catch(()=>{});
    try{localStorage.removeItem("ghhf_agent_session");localStorage.removeItem(AGENT_TOKEN_KEY);}catch{}
    setAgentSession(null);
    navigate("/agent/login");
  }
  function agentSessionExpired(){
    try{localStorage.removeItem("ghhf_agent_session");localStorage.removeItem(AGENT_TOKEN_KEY);sessionStorage.setItem("ghhf_agent_expired","1");}catch{}
    setAgentSession(null);
    navigate("/agent/login");
  }

  // Independent Sub-Agent portal session.
  const [subAgentSession,setSubAgentSession] = useState<SubAgentSession | null>(() => {
    try {
      const raw = localStorage.getItem("ghhf_subagent_session");
      const tok = localStorage.getItem(SUBAGENT_TOKEN_KEY);
      if (!raw || !tok) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.token ? parsed : null;
    } catch { return null; }
  });
  function subAgentLogin(next:SubAgentSession){
    try{localStorage.setItem("ghhf_subagent_session",JSON.stringify(next));localStorage.setItem(SUBAGENT_TOKEN_KEY,next.token);}catch{}
    setSubAgentSession(next);
    navigate("/sub-agent/dashboard");
  }
  function subAgentLogout(){
    if(subAgentSession) void api("/auth/logout",subAgentSession.token,{method:"POST"}).catch(()=>{});
    try{localStorage.removeItem("ghhf_subagent_session");localStorage.removeItem(SUBAGENT_TOKEN_KEY);}catch{}
    setSubAgentSession(null);
    navigate("/sub-agent/login");
  }
  function subAgentExpired(){
    try{localStorage.removeItem("ghhf_subagent_session");localStorage.removeItem(SUBAGENT_TOKEN_KEY);sessionStorage.setItem("ghhf_subagent_expired","1");}catch{}
    setSubAgentSession(null);
    navigate("/sub-agent/login");
  }

  // Independent Employee portal session.
  const [employeeSession,setEmployeeSession] = useState<EmployeeSession | null>(() => {
    try {
      const raw = localStorage.getItem("ghhf_employee_session");
      const tok = localStorage.getItem(EMPLOYEE_TOKEN_KEY);
      if (!raw || !tok) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.token ? parsed : null;
    } catch { return null; }
  });
  function employeeLogin(next:EmployeeSession){
    try{localStorage.setItem("ghhf_employee_session",JSON.stringify(next));localStorage.setItem(EMPLOYEE_TOKEN_KEY,next.token);}catch{}
    setEmployeeSession(next);
    navigate("/employee/dashboard");
  }
  function employeeLogout(){
    if(employeeSession) void api("/auth/logout",employeeSession.token,{method:"POST"}).catch(()=>{});
    try{localStorage.removeItem("ghhf_employee_session");localStorage.removeItem(EMPLOYEE_TOKEN_KEY);}catch{}
    setEmployeeSession(null);
    navigate("/employee/login");
  }
  function employeeSessionExpired(){
    try{localStorage.removeItem("ghhf_employee_session");localStorage.removeItem(EMPLOYEE_TOKEN_KEY);sessionStorage.setItem("ghhf_employee_expired","1");}catch{}
    setEmployeeSession(null);
    navigate("/employee/login");
  }

  // Independent Member portal session.
  const [memberSession,setMemberSession] = useState<MemberSession | null>(() => {
    try {
      const raw = localStorage.getItem("ghhf_member_session");
      const tok = localStorage.getItem(MEMBER_TOKEN_KEY);
      if (!raw || !tok) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.token ? parsed : null;
    } catch { return null; }
  });
  function memberLogin(next:MemberSession){
    try{localStorage.setItem("ghhf_member_session",JSON.stringify(next));localStorage.setItem(MEMBER_TOKEN_KEY,next.token);}catch{}
    setMemberSession(next);
    navigate("/member/dashboard");
  }
  function memberLogout(){
    if(memberSession) void api("/auth/logout",memberSession.token,{method:"POST"}).catch(()=>{});
    try{localStorage.removeItem("ghhf_member_session");localStorage.removeItem(MEMBER_TOKEN_KEY);}catch{}
    setMemberSession(null);
    navigate("/member/login");
  }
  function memberSessionExpired(){
    try{localStorage.removeItem("ghhf_member_session");localStorage.removeItem(MEMBER_TOKEN_KEY);sessionStorage.setItem("ghhf_member_expired","1");}catch{}
    setMemberSession(null);
    navigate("/member/login");
  }

  async function logout() {
    try{sessionStorage.removeItem(adminKey);}catch{}
    clearDonationIntent();
    setSession(null);
    setOfferDonations(false);
    setSelfNotifications(false);
    setEmployeeSession(null);
    try{localStorage.removeItem("ghhf_employee_session");localStorage.removeItem(EMPLOYEE_TOKEN_KEY);}catch{}
    if (session) {
      try {
        await api("/auth/logout",session.token,{method:"POST"});
      } catch (e) {
        console.error("Server logout failed",e);
      }
    }
  }

  function updateQaPopupMute(muted:boolean){
    if(!qaPopupControl||!session)return;
    try{writeQaPopupSuppression(localStorage,session.user.id,muted);}catch{}
    setCampaignPresentationSuppressed(muted);
    traceSuppression(muted);
    setQaPopupMuted(muted);
  }

  function startSession(next:Session) {
    try{
      if(next.user.role_code==="ADMIN")sessionStorage.setItem(adminKey,next.token);
      else sessionStorage.removeItem(adminKey);
    }catch{}
    clearDonationIntent();
    const destination=dashboardLoginDestination(window.location.hash,next.user.role_code);
    setOfferDonations(Boolean(destination));
    if(destination)withNavigationTrace({component:"Authentication",reason:"discard retained Donations route on sign-in",explicitClick:false},()=>window.history.replaceState(null,"",destination));
    let muted=false;
    try{muted=qaPopupControl&&readQaPopupSuppression(localStorage,next.user.id);}catch{}
    setCampaignPresentationSuppressed(muted);
    traceSuppression(muted);
    setQaPopupMuted(muted);
    setSession(next);
  }

  if (location.pathname==="/sub-admin"||location.pathname.startsWith("/sub-admin/")) return <AgentErrorBoundary><SubAdminPortal/></AgentErrorBoundary>;

  // ===== Independent Sub-Agent Portal routes =====
  if (location.pathname.startsWith("/sub-agent")) {
    if (location.pathname === "/sub-agent/login") {
      if (subAgentSession) return <Navigate to="/sub-agent/dashboard" replace/>;
      let expired = false;
      try { expired = sessionStorage.getItem("ghhf_subagent_expired") === "1"; } catch {}
      return <AgentErrorBoundary><SubAgentLogin onLogin={subAgentLogin} expired={expired}/></AgentErrorBoundary>;
    }
    if (!subAgentSession) return <Navigate to="/sub-agent/login" replace/>;
    return <AgentErrorBoundary onReset={() => setSubAgentSession(subAgentSession)}><SubAgentDashboard key="subagent-dashboard" session={subAgentSession} token={subAgentSession.token} onLogout={subAgentLogout}/></AgentErrorBoundary>;
  }

  // ===== Independent Employee Portal routes =====
  if (location.pathname.startsWith("/employee")) {
    if (location.pathname === "/employee/login") {
      if (employeeSession) return <Navigate to="/employee/dashboard" replace/>;
      let expired = false;
      try { expired = sessionStorage.getItem("ghhf_employee_expired") === "1"; } catch {}
      return <AgentErrorBoundary><EmployeeLogin onLogin={employeeLogin} expired={expired}/></AgentErrorBoundary>;
    }
    if (!employeeSession) return <Navigate to="/employee/login" replace/>;
    return <AgentErrorBoundary onReset={() => setEmployeeSession(employeeSession)}><EmployeeDashboard key="employee-dashboard" session={employeeSession} pathname={location.pathname} onLogout={employeeLogout} onSessionExpired={employeeSessionExpired}/></AgentErrorBoundary>;
  }

  // ===== Independent Member Portal routes =====
  if (location.pathname.startsWith("/member")) {
    if (location.pathname === "/member/login") {
      if (memberSession) return <Navigate to="/member/dashboard" replace/>;
      let expired = false;
      try { expired = sessionStorage.getItem("ghhf_member_expired") === "1"; } catch {}
      return <AgentErrorBoundary portal="Member"><MemberLogin onLogin={memberLogin} expired={expired}/></AgentErrorBoundary>;
    }
    if (!memberSession) return <Navigate to="/member/login" replace/>;
    return <AgentErrorBoundary portal="Member" onReset={() => setMemberSession(memberSession)}><MemberDashboard key="member-dashboard" session={memberSession} token={memberSession.token} onLogout={memberLogout} onSessionExpired={memberSessionExpired}/></AgentErrorBoundary>;
  }

  // ===== Independent Agent Portal routes =====
  if (isAgentRoute) {
    if (location.pathname === "/agent/login") {
      if (agentSession) return <Navigate to="/agent/dashboard" replace/>;
      let expired = false;
      try { expired = sessionStorage.getItem("ghhf_agent_expired") === "1"; } catch {}
      return <AgentErrorBoundary><AgentLogin onLogin={agentLogin} expired={expired}/></AgentErrorBoundary>;
    }
    if (!agentSession) return <Navigate to="/agent/login" replace/>;
    return <AgentErrorBoundary onReset={() => setAgentSession(agentSession)}><AgentDashboard key="agent-dashboard" session={agentSession} token={agentSession.token} onLogout={agentLogout} onSessionExpired={agentSessionExpired}/></AgentErrorBoundary>;
  }

  // ===== Administration flow (unchanged) =====
  if(restoring&&!session)return <main role="status">Checking session…</main>;
  if (!session) return <Login
    onLogin={startSession}
    theme={theme}
    toggle={toggle}
  />;

  if (session.user.role_code === "AGENT" || session.user.role_code === "SUB_AGENT") {
    return <Navigate to="/agent/login" replace/>;
  }

  if (session.user.role_code === "EMPLOYEE") {
    return <Navigate to="/employee/login" replace/>;
  }

  if (session.user.role_code === "MEMBER") {
    return <Navigate to="/member/login" replace/>;
  }

  if (session.user.role_code === "SUB_ADMIN") {
    return <Navigate to="/sub-admin/login" replace/>;
  }

  if (session.user.role_code !== "ADMIN") {
    const canRequest=["SUB_ADMIN","EMPLOYEE","AGENT","SUB_AGENT","MEMBER"].includes(session.user.role_code);
    if (!canRequest) return <div className="restricted-screen">
      <ShieldCheck size={45}/>
      <h1>Workspace unavailable</h1>
      <button className="primary" onClick={logout}>Sign out</button>
    </div>;

    return <main className="donation-self-service">
      <header className="broadcast-title">
        <Brand/>
        <NavLink to="/">Donation requests</NavLink>
        <button className="secondary" onClick={logout}>Sign out</button>
      </header>
      <Routes>
        <Route path={CAMPAIGN_DETAILS_PATH+"/:id"} element={<DonationCampaignDetails token={session.token} backTo="/"/>}/>
        <Route path="/yojana" element={<BenefitWorkspace token={session.token} his={false} pageName={location.search.includes("scheme=")?"My Applications":"Yojana Overview"} roleCode={session.user.role_code}/>}/>
        <Route path="/my-donation-requests" element={<Master17Broadcast name="My Donation Requests" token={session.token} role={session.user.role_code}/>}/>
        <Route path="*" element={<>
          <NavLink to="/my-donation-requests">My Donation Requests</NavLink>{" "}<NavLink to="/yojana">Yojana</NavLink>
          <Master17Broadcast name="Raise Donation Request" token={session.token} role={session.user.role_code}/>
          <button className="secondary" type="button" onClick={()=>setSelfNotifications(true)}><Bell size={17}/> Notifications</button>
          {selfNotifications&&<NotificationCenter token={session.token} userId={session.user.id} close={()=>setSelfNotifications(false)}/>}
        </>}/>
      </Routes>
      {!qaPopupMuted&&<DonationCampaignPopup token={session.token} userId={session.user.id} role={session.user.role_code}/>}
    </main>;
  }

  return <Dashboard session={session} theme={theme}
    toggle={toggle} logout={logout} qaPopupMuted={qaPopupMuted} onQaPopupMuted={updateQaPopupMute}
    offerDonations={offerDonations} dismissDonationsOffer={()=>setOfferDonations(false)}/>;
}

createRoot(document.getElementById("root")!).render(<AgentErrorBoundary portal="GHHF"><App/></AgentErrorBoundary>);

