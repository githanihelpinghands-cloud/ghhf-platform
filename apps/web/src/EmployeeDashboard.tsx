import PremiumFoundationAnimation from "./PremiumFoundationAnimation";
import FoundationLogo from "./FoundationLogo";
import { IdentityCardWorkspace } from "./IdentityCards";
import { useLocation } from "react-router-dom";
import React, { useState, useEffect, useMemo } from "react";
import { LayoutDashboard, User, IdCard, FileText, Banknote, TrendingUp, PiggyBank, Clock, Bell, LogOut, Menu, X, Sun, Moon, PlusCircle, Megaphone, History, Gift, Camera, Activity, CalendarDays, Rocket, CirclePlay, Archive, CheckCircle2, Calendar, CircleMinus, Headphones, Target, Settings } from "lucide-react";
import { ApiError, employeeRequest } from "./api";
import type { EmployeeSession } from "./EmployeeLogin";
import EmployeeProfile from "./EmployeeProfile";
import EmployeeAttendance from "./EmployeeAttendance";
import EmployeeTasks from "./EmployeeTasks";
import EmployeeLeave from "./EmployeeLeave";
import EmployeePayroll from "./EmployeePayroll";
import EmployeeIncentives from "./EmployeeIncentives";
import EmployeeDocuments from "./EmployeeDocuments";
import EmployeePermissions from "./EmployeePermissions";
import EmployeeManagement from "./EmployeeManagement";
import EmployeeWorkReports from "./EmployeeWorkReports";
import { Master17Broadcast } from "./Master17Broadcast";
import YojanaSchemePage from "./YojanaSchemePage";
import DeathClaimWorkspace from "./DeathClaimWorkspace";
import BenefitWorkspace from "./BenefitWorkspace";
import NotificationCenter from "./NotificationCenter";
import "./EmployeeDashboard.css";

function employeeGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB",{
    timeZone:"Asia/Kolkata",hour:"2-digit",hourCycle:"h23"
  }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const formatMinutes=(minutes:number)=>Math.floor(minutes/60)+"h "+minutes%60+"m";

interface Overview {
  workforce: { day: string; completed: number; work_minutes: number }[];
  user: { employee_id: string | null; designation_name: string | null; full_name: string; email: string; id: string; role_code: string; phone: string | null; address: string | null; department: string | null; joining_date: string | null };
  missionQueue: { id: string; task_title: string; status: string; deadline: string }[];
  taskCompletionPercentage: number;
  attendancePercentage: number;
  targetAchievementPercentage: number | null;
  todayStats: { approvedTasks: number; pendingTasks: number; completedTasks: number; totalTasks: number };
  attendance: { status: string; checkIn: string | null; checkOut: string | null; workingMinutes: number; overtimeMinutes: number };
  tasks: { assigned: number; inProgress: number; completed: number; pending: number };
  leaveBalance: { monthlyAllowance: number | null; used: number; pending: number; remaining: number | null };
  salarySummary: { basic: number; allowances: number; incentives: number; deductions: number; gross: number; net: number } | null;
}

export function EmployeeDashboard({
  session,
  pathname,
  onLogout,
  onSessionExpired,
}: {
  session: EmployeeSession;
  pathname: string;
  onLogout: () => void;
  onSessionExpired: () => void;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string>("");
  const [permissions, setPermissions] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    void employeeRequest<{ permissions: string[] }>("/employee/permissions", { signal: controller.signal })
      .then((result) => setPermissions(result.permissions), () => {});
    employeeRequest<Overview>("/employee/dashboard/overview", { signal: controller.signal })
      .then(setOverview, (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && failure.status === 401) onSessionExpired();
        else setError(failure instanceof Error ? failure.message : "Unable to load the employee overview.");
      });
    return () => controller.abort();
  }, [session.token, onSessionExpired]);

  const portalSearch = useLocation().search;
  const [activePage, setActivePage] = useState(() => {
    const routeMap: Record<string, string> = {
      "/employee/profile": "profile",
      "/employee/attendance": "my-attendance",
      "/employee/tasks": "assigned-tasks",
      "/employee/work-reports": "daily-work-report",
      "/employee/leave": "my-leave-requests",
      "/employee/salary": "salary-overview",
      "/employee/incentives": "my-incentives",
      "/employee/documents": "employee-id-card",
      "/employee/permissions": "assigned-operations",
    };
    return routeMap[pathname] ?? "dashboard";
  });

  useEffect(() => {
    const view = new URLSearchParams(portalSearch).get("view");
    if (view && ["my-donation-requests", "beti-padhao", "shaadi-yojana", "my-claim-his", "death-claim", "daily-work-report"].includes(view)) {
      setActivePage(view);
    }
    if (pathname === "/employee/work-reports") setActivePage("daily-work-report");
  }, [pathname, portalSearch]);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ghhf_employee_theme") === "dark";
    } catch {
      return false;
    }
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  const EMPLOYEE_NAV_GROUPS = useMemo(
    () => [
      {
        label: "Workspace",
        items: [
          { id: "dashboard", label: "Orbital Mission Intelligence", icon: LayoutDashboard },
          { id: "profile", label: "Profile", icon: User },
        ],
      },
      {
        label: "Attendance Management",
        items: [
          { id: "submit-attendance", label: "Submit Attendance Evidence", icon: Camera },
          { id: "my-attendance", label: "My Attendance", icon: Clock },
          { id: "attendance-history", label: "Attendance History", icon: History },
          { id: "working-hours", label: "Working Hours", icon: Activity },
          { id: "overtime-records", label: "Overtime Records", icon: TrendingUp },
          { id: "monthly-attendance-report", label: "Monthly Attendance Report", icon: CalendarDays },
        ],
      },
      {
        label: "Task Management",
        items: [
          { id: "assigned-tasks", label: "Assigned Tasks", icon: Rocket },
          { id: "in-progress", label: "In Progress", icon: CirclePlay },
          { id: "submitted-for-approval", label: "Submitted for Approval", icon: Archive },
          { id: "completed-tasks", label: "Completed Tasks", icon: CheckCircle2 },
          { id: "daily-work-report", label: "Daily Work Report", icon: FileText },
          { id: "task-history", label: "Task History", icon: History },
        ],
      },
      {
        label: "Leave Management",
        items: [
          { id: "apply-leave", label: "Apply Leave", icon: Calendar },
          { id: "my-leave-requests", label: "My Leave Requests", icon: FileText },
          { id: "monthly-leave-balance", label: "Monthly Leave Balance", icon: PiggyBank },
          { id: "leave-history", label: "Leave History", icon: History },
        ],
      },
      {
        label: "Salary & Incentives",
        items: [
          { id: "salary-overview", label: "Salary Overview", icon: Banknote },
          { id: "salary-history", label: "Salary History", icon: History },
          { id: "salary-slips", label: "Salary Slips", icon: FileText },
          { id: "salary-deductions", label: "Salary Deductions", icon: CircleMinus },
          { id: "my-incentives", label: "My Incentives", icon: Gift },
          { id: "incentive-history", label: "Incentive History", icon: History },
        ],
      },
      {
        label: "Assigned Operations",
        items: [
          { id: "assigned-operations", label: "Authorized Operations", icon: Headphones },
        ],
      },
      {
        label: "Donation & Fundraising",
        items: [
          { id: "raise-donation-request", label: "Raise Donation Request", icon: PlusCircle },
          { id: "my-donation-requests", label: "My Donation Requests", icon: FileText },
          { id: "active-donation-campaigns", label: "Active Donation Campaigns", icon: Megaphone },
          { id: "donation-progress", label: "Donation Progress", icon: TrendingUp },
          { id: "donation-history", label: "Donation History", icon: History },
        ],
      },
      {
        label: "Yojana Management",
        items: [
          { id: "beti-padhao", label: "Beti Padhao Yojana", icon: FileText },
          { id: "shaadi-yojana", label: "Shaadi Yojana", icon: FileText },
        ],
      },
      {
        label: "Claim Management",
        items: [
          { id: "my-claim-his", label: "My Claim (HIS)", icon: FileText },
          { id: "death-claim", label: "Death Claim", icon: FileText },
        ],
      },
      {
        label: "Official Documents",
        items: [
          { id: "employee-id-card", label: "Employee ID Card", icon: IdCard },
          { id: "appointment-letter", label: "Appointment Letter", icon: FileText },
        ],
      },
      {
        label: "Communication",
        items: [
          { id: "notifications", label: "Notifications", icon: Bell },
        ],
      },
      {
        label: "Settings",
        items: [
          { id: "appearance", label: "Appearance", icon: Sun },
        ],
      },
    ],
    []
  );

  const toggleTheme = () =>
    setIsDark((prev) => {
      try {
        localStorage.setItem("ghhf_employee_theme", !prev ? "dark" : "light");
      } catch {}
      return !prev;
    });

  const toggleSidebar = () => setSidebarOpen(!sidebarOpen);
  const closeSidebar = () => setSidebarOpen(false);
  const handleLogout = onLogout;

  const colors = useMemo(
    () =>
      Object.fromEntries(
        ["--text-muted", "--primary-accent", "--cyan-accent", "--violet-accent", "--amber-accent"].map((name) => [
          name,
          `var(${name})`,
        ])
      ),
    []
  );

  const orbitalData = useMemo(
    () =>
      overview && {
        taskCompletion: overview.taskCompletionPercentage,
        attendancePercentage: overview.attendancePercentage,
        targetAchievement: overview.targetAchievementPercentage,
      },
    [overview]
  );

  const workforcePeak = useMemo(
    () => Math.max(1, ...(overview?.workforce ?? []).map((day) => day.completed)),
    [overview]
  );

  const bentoData = useMemo(
    () =>
      overview && {
        ...overview,
        salary: overview.salarySummary,
        leave: overview.leaveBalance,
      },
    [overview]
  );

  const [metric, setMetric] = useState<"taskCompletion" | "attendancePercentage" | "targetAchievement">("taskCompletion");
  

  const themeIcon = isDark ? <Sun size={16} /> : <Moon size={16} />;

  const renderActivePage = () => {
    switch (activePage) {
      case "profile":
        return <EmployeeProfile />;
      case "submit-attendance":
      case "my-attendance":
      case "attendance-history":
      case "working-hours":
      case "overtime-records":
      case "monthly-attendance-report":
        return <EmployeeAttendance activeTab={activePage} onTabChange={setActivePage} />;
      case "assigned-tasks":
      case "in-progress":
      case "submitted-for-approval":
      case "completed-tasks":
      case "task-history":
        return <EmployeeTasks activeTab={activePage} />;
      case "daily-work-report":
        return <EmployeeWorkReports token={session.token} userId={session.user.id} admin={false} />;
      case "apply-leave":
      case "my-leave-requests":
      case "monthly-leave-balance":
      case "leave-history":
        return <EmployeeLeave activeTab={activePage} />;
      case "salary-overview":
      case "salary-history":
      case "salary-slips":
      case "salary-deductions":
        return <EmployeePayroll activeTab={activePage} />;
      case "my-incentives":
      case "incentive-history":
        return <EmployeeIncentives activeTab={activePage} />;
      case "employee-id-card": return <IdentityCardWorkspace token={session.token}/>;
      case "appointment-letter":
        return <EmployeeDocuments activeTab={activePage} />;
      case "assigned-operations":
        return (
          <>
            <EmployeePermissions />
            {permissions.some((permission) =>
              ["EMPLOYEE_REGISTER", "EMPLOYEE_RECORD_ATTENDANCE", "EMPLOYEE_ASSIGN_TASK"].includes(permission)
            ) && (
              <EmployeeManagement token={session.token} admin={false} />
            )}
          </>
        );
      case "raise-donation-request":
      case "my-donation-requests":
      case "active-donation-campaigns":
      case "donation-progress":
      case "donation-history":
        return (
          <Master17Broadcast
            key={activePage}
            name={EMPLOYEE_NAV_GROUPS.find((g) => g.label === "Donation & Fundraising")?.items.find((i) => i.id === activePage)?.label ?? "My Donation Requests"}
            token={session.token}
            role="EMPLOYEE"
          />
        );
      case "beti-padhao":
      case "shaadi-yojana":
        return (
          <YojanaSchemePage
            key={activePage}
            scheme={activePage === "beti-padhao" ? "BETI_PADHAO" : "SHAADI"}
            token={session.token}
          />
        );
      case "death-claim":
        return <DeathClaimWorkspace token={session.token} />;
      case "my-claim-his":
        return <BenefitWorkspace token={session.token} his pageName="My Claim" roleCode="EMPLOYEE" />;
      case "notifications":
        return (
          <NotificationCenter
            token={session.token}
            userId={session.user.id}
            close={() => setActivePage("dashboard")}
            resolveDestination={(destination) =>
              destination.startsWith("/my-donation-requests")
                ? "/employee/dashboard?view=my-donation-requests" + (destination.includes("?") ? "&" + destination.split("?")[1] : "")
                : destination
            }
          />
        );
      case "appearance":
        return (
          <button type="button" onClick={toggleTheme} className="employee-theme-toggle-btn">
            {isDark ? "Emerald Crystal Light" : "Obsidian Cyber Dark"}
          </button>
        );
      default:
        if (error) return <p role="alert" className="employee-error-message">{error}</p>;
        if (!bentoData || !orbitalData) return <p role="status" className="employee-loading-message">Loading employee overview…</p>;
        return (
          <>
            <section className="employee-identity-card" aria-label="Employee identity">
              <div className="employee-identity-icon" aria-hidden="true"><FoundationLogo size={40}/></div>
              <div><div className="employee-welcome-greeting">{employeeGreeting()}</div><h1>{bentoData.user.full_name}</h1>
                <p>{[bentoData.user.designation_name,bentoData.user.department].filter(Boolean).join(" · ")||"Employee"}</p></div>
              {bentoData.user.employee_id&&<span className="employee-identity-number">{bentoData.user.employee_id}</span>}
              <button type="button" onClick={()=>setActivePage("profile")}>View profile</button>
              <PremiumFoundationAnimation compact/>
            </section>
            <section className="employee-orbital-section">
              <div className="employee-orbital-section-header">
                <h2 className="employee-section-title">Orbital Mission Intelligence</h2>
                <p className="employee-section-subtitle">Real-time performance metrics from authorized records</p>
              </div>
              <div className="employee-orbital-container">
                <div className="employee-orbital-visualization">
                  <div className="employee-orbital-plot">
                    <div className="employee-orbital-center">
                      <div className="employee-orbital-value">{orbitalData[metric] == null ? "—" : orbitalData[metric] + "%"}</div>
                      <div className="employee-orbital-label">
                        {metric === "taskCompletion"
                          ? "Task completion"
                          : metric === "attendancePercentage"
                          ? "Verified attendance"
                          : "Target achievement"}
                      </div>
                    </div>
                    <div className="employee-orbital-rings">
                      <div className="employee-orbit-ring outer">
                        <svg className="employee-orbit-svg" viewBox="0 0 100 100">
                          <circle cx="50" cy="50" r="45" stroke={colors["--text-muted"]} strokeWidth="8" fill="none" opacity="0.2" />
                          <circle
                            cx="50"
                            cy="50"
                            r="45"
                            stroke={colors["--primary-accent"]}
                            strokeWidth="8"
                            fill="none"
                            strokeDasharray="282.74"
                            strokeDashoffset={`${282.74 - (orbitalData.taskCompletion / 100) * 282.74}`}
                          />
                        </svg>
                      </div>
                      <div className="employee-orbit-ring middle">
                        <svg className="employee-orbit-svg" viewBox="0 0 100 100">
                          <circle cx="50" cy="50" r="35" stroke={colors["--text-muted"]} strokeWidth="8" fill="none" opacity="0.2" />
                          <circle
                            cx="50"
                            cy="50"
                            r="35"
                            stroke={colors["--cyan-accent"]}
                            strokeWidth="8"
                            fill="none"
                            strokeDasharray="219.91"
                            strokeDashoffset={`${219.91 - (orbitalData.attendancePercentage / 100) * 219.91}`}
                          />
                        </svg>
                      </div>
                      <div className="employee-orbit-ring inner">
                        <svg className="employee-orbit-svg" viewBox="0 0 100 100">
                          <circle cx="50" cy="50" r="25" stroke={colors["--text-muted"]} strokeWidth="8" fill="none" opacity="0.2" />
                          <circle
                            cx="50"
                            cy="50"
                            r="25"
                            stroke={colors["--violet-accent"]}
                            strokeWidth="8"
                            fill="none"
                            strokeDasharray="157.08"
                            strokeDashoffset={`${157.08 - ((orbitalData.targetAchievement ?? 0) / 100) * 157.08}`}
                          />
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div className="employee-orbital-controls" aria-label="Orbital metrics">
                    <button
                      type="button"
                      aria-pressed={metric === "taskCompletion"}
                      onClick={() => setMetric("taskCompletion")}
                    >
                      Approved tasks
                    </button>
                    <button
                      type="button"
                      aria-pressed={metric === "attendancePercentage"}
                      onClick={() => setMetric("attendancePercentage")}
                    >
                      Verified attendance
                    </button>
                    <button
                      type="button"
                      aria-pressed={metric === "targetAchievement"}
                      onClick={() => setMetric("targetAchievement")}
                    >
                      Target achievement
                    </button>
                  </div>
                </div>
                <div className="employee-orbital-metrics">
                  <div className="employee-orbital-metric">
                    <div className="employee-orbital-metric-value">{bentoData.todayStats.approvedTasks}</div>
                    <div className="employee-orbital-metric-label">Approved Tasks</div>
                  </div>
                  <div className="employee-orbital-metric">
                    <div className="employee-orbital-metric-value">{bentoData.todayStats.completedTasks}</div>
                    <div className="employee-orbital-metric-label">Approved Today</div>
                  </div>
                  <div className="employee-orbital-metric">
                    <div className="employee-orbital-metric-value">{bentoData.leave.remaining ?? "Not configured"}</div>
                    <div className="employee-orbital-metric-label">Leave Balance</div>
                  </div>
                </div>
              </div>
            </section>

            <section className="employee-bento-section">
              <div className="employee-section-header">
                <h2 className="employee-section-title">Workspace Overview</h2>
                <p className="employee-section-subtitle">Your daily work at a glance</p>
              </div>
              <div className="employee-bento-grid">
                <div className="employee-bento-card">
                  <div className="employee-bento-card-header">
                    <h3 className="employee-bento-card-title">Task Summary</h3>
                    <span className="employee-bento-card-badge">Overview</span>
                  </div>
                  <div className="employee-bento-card-content">
                    <div className="employee-bento-metrics">
                      <div className="employee-bento-metric">
                        <div className="employee-bento-metric-value">{bentoData.todayStats.approvedTasks}</div>
                        <div className="employee-bento-metric-label">Approved</div>
                      </div>
                      <div className="employee-bento-metric">
                        <div className="employee-bento-metric-value">{bentoData.todayStats.pendingTasks}</div>
                        <div className="employee-bento-metric-label">Pending</div>
                      </div>
                      <div className="employee-bento-metric">
                        <div className="employee-bento-metric-value">{bentoData.todayStats.completedTasks}</div>
                        <div className="employee-bento-metric-label">Completed</div>
                      </div>
                      <div className="employee-bento-metric">
                        <div className="employee-bento-metric-value">{bentoData.todayStats.totalTasks}</div>
                        <div className="employee-bento-metric-label">Total</div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="employee-bento-card employee-bento-tall">
                  <div className="employee-bento-card-header">
                    <h3 className="employee-bento-card-title">Attendance Summary</h3>
                    <span className={`employee-bento-card-badge attendance-${bentoData.attendance.status}`}>{bentoData.attendance.status}</span>
                  </div>
                  <div className="employee-bento-card-content">
                    <div className="employee-attendance-details">
                      <div className="employee-attendance-item">
                        <div className="employee-attendance-item-label">Check-in</div>
                        <div className="employee-attendance-item-value">{bentoData.attendance.checkIn || "--"}</div>
                      </div>
                      <div className="employee-attendance-item">
                        <div className="employee-attendance-item-label">Check-out</div>
                        <div className="employee-attendance-item-value">{bentoData.attendance.checkOut || "--"}</div>
                      </div>
                      <div className="employee-attendance-item">
                        <div className="employee-attendance-item-label">Working Hours</div>
                        <div className="employee-attendance-item-value">{formatMinutes(bentoData.attendance.workingMinutes)}</div>
                      </div>
                      <div className="employee-attendance-item">
                        <div className="employee-attendance-item-label">Overtime</div>
                        <div className="employee-attendance-item-value">{formatMinutes(bentoData.attendance.overtimeMinutes)}</div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="employee-bento-card employee-bento-wide">
                  <div className="employee-bento-card-header">
                    <h3 className="employee-bento-card-title">Task Management</h3>
                    <button className="employee-bento-card-action" onClick={() => setActivePage("assigned-tasks")}>
                      View All
                    </button>
                  </div>
                  <div className="employee-bento-card-content">
                    <div className="employee-task-summary">
                      <div className="employee-task-metric">
                        <div className="employee-task-metric-icon">
                          <Rocket size={16} />
                        </div>
                        <div className="employee-task-metric-info">
                          <div className="employee-task-metric-value">{bentoData.tasks.assigned}</div>
                          <div className="employee-task-metric-label">Assigned</div>
                        </div>
                      </div>
                      <div className="employee-task-metric">
                        <div className="employee-task-metric-icon">
                          <CirclePlay size={16} />
                        </div>
                        <div className="employee-task-metric-info">
                          <div className="employee-task-metric-value">{bentoData.tasks.inProgress}</div>
                          <div className="employee-task-metric-label">In Progress</div>
                        </div>
                      </div>
                      <div className="employee-task-metric">
                        <div className="employee-task-metric-icon">
                          <Archive size={16} />
                        </div>
                        <div className="employee-task-metric-info">
                          <div className="employee-task-metric-value">{bentoData.tasks.completed}</div>
                          <div className="employee-task-metric-label">Completed</div>
                        </div>
                      </div>
                      <div className="employee-task-metric">
                        <div className="employee-task-metric-icon">
                          <FileText size={16} />
                        </div>
                        <div className="employee-task-metric-info">
                          <div className="employee-task-metric-value">{bentoData.tasks.pending}</div>
                          <div className="employee-task-metric-label">Pending</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="employee-bento-card employee-bento-tall">
                  <div className="employee-bento-card-header">
                    <h3 className="employee-bento-card-title">Salary &amp; Incentives</h3>
                    <span className="employee-bento-card-badge">Monthly</span>
                  </div>
                  <div className="employee-bento-card-content">
                    <div className="employee-salary-summary">
                      <div className="employee-salary-item">
                        <div className="employee-salary-item-label">Basic Salary</div>
                        <div className="employee-salary-item-value">
                          {bentoData.salary
                            ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(bentoData.salary.basic)
                            : "No record"}
                        </div>
                      </div>
                      <div className="employee-salary-item">
                        <div className="employee-salary-item-label">Allowances</div>
                        <div className="employee-salary-item-value">
                          {bentoData.salary
                            ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(bentoData.salary.allowances)
                            : "No record"}
                        </div>
                      </div>
                      <div className="employee-salary-item">
                        <div className="employee-salary-item-label">Incentives</div>
                        <div className="employee-salary-item-value">
                          {bentoData.salary
                            ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(bentoData.salary.incentives)
                            : "No record"}
                        </div>
                      </div>
                      <div className="employee-salary-item">
                        <div className="employee-salary-item-label">Deductions</div>
                        <div className="employee-salary-item-value">
                          {bentoData.salary
                            ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(bentoData.salary.deductions)
                            : "No record"}
                        </div>
                      </div>
                      <div className="employee-salary-item employee-salary-item-total">
                        <div className="employee-salary-item-label">Net Earnings</div>
                        <div className="employee-salary-item-value">
                          {bentoData.salary
                            ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(bentoData.salary.net)
                            : "No record"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="employee-bento-card">
                  <div className="employee-bento-card-header">
                    <h3 className="employee-bento-card-title">Leave Balance</h3>
                    <button className="employee-bento-card-action" onClick={() => setActivePage("apply-leave")}>
                      Apply Leave
                    </button>
                  </div>
                  <div className="employee-bento-card-content">
                    <div className="employee-leave-summary">
                      <div className="employee-leave-item">
                        <div className="employee-leave-item-label">Monthly Allowance</div>
                        <div className="employee-leave-item-value">{bentoData.leave.monthlyAllowance ?? "Not configured"}</div>
                      </div>
                      <div className="employee-leave-item">
                        <div className="employee-leave-item-label">Approved</div>
                        <div className="employee-leave-item-value">{bentoData.leave.used}</div>
                      </div>
                      <div className="employee-leave-item">
                        <div className="employee-leave-item-label">Pending</div>
                        <div className="employee-leave-item-value">{bentoData.leave.pending}</div>
                      </div>
                      <div className="employee-leave-item employee-leave-item-remaining">
                        <div className="employee-leave-item-label">Remaining</div>
                        <div className="employee-leave-item-value">{bentoData.leave.remaining ?? "Not configured"}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="employee-bento-grid employee-workforce">
              <article className="employee-bento-card employee-bento-wide">
                <h2>Quantum Workforce Wave</h2>
                <p>Approved task completions over the last 30 days</p>
                <div className="employee-wave" aria-label="Daily approved task completions">
                  {bentoData.workforce.map((day) => (
                    <div
                      key={day.day}
                      title={day.day + " · " + day.completed + " completed"}
                      style={{ height: (8 + 92 * day.completed / workforcePeak) + "%" }}
                    />
                  ))}
                </div>
              </article>
              <article className="employee-bento-card">
                <h2>Personal activity</h2>
                <p>Recorded working minutes over the last 30 days</p>
                <div className="employee-heatmap">
                  {bentoData.workforce.map((day) => (
                    <span key={day.day} title={day.day + " · " + day.work_minutes + " minutes"} className={day.work_minutes ? "recorded" : ""} />
                  ))}
                </div>
              </article>
              <article className="employee-bento-card">
                <h2>Mission queue</h2>
                {bentoData.missionQueue.length ? (
                  <ul>
                    {bentoData.missionQueue.map((task) => (
                      <li key={task.id}>
                        <button onClick={() => setActivePage("assigned-tasks")}>{task.task_title}</button>
                        <small>{new Date(task.deadline).toLocaleDateString("en-IN")}</small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No active assignments.</p>
                )}
              </article>
            </section>
          </>
        );
    }
  };

  return (
    <div className={`employee-dashboard ${isDark ? "dark" : "light"}`}>
      <header className="employee-header">
        <div className="employee-header-left">
          <button
            className="employee-menu-btn"
            aria-label="Open navigation"
            aria-controls="employee-portal-sidebar"
            aria-expanded={sidebarOpen}
            onClick={toggleSidebar}
          >
            <Menu size={20} />
          </button>
          <div className="employee-brand">
            <div className="employee-brand-icon">
              <FoundationLogo/>
            </div>
            <div className="employee-brand-text">
              <div className="employee-brand-name">GHHF Employee Portal</div>
              <div className="employee-brand-subtitle">Foundation Workforce Management</div>
            </div>
          </div>
        </div>
        <div className="employee-header-right">
          <button className="employee-theme-toggle" onClick={toggleTheme} aria-label={isDark ? "Light mode" : "Dark mode"}>
            {themeIcon}
          </button>
          <div className="employee-user-profile">
            <div className="employee-user-info">
              <div className="employee-user-name">{session.user.full_name}</div>
              <div className="employee-user-role">
                {overview?.user.designation_name ?? "Employee"}{overview?.user.employee_id ? " · " + overview.user.employee_id : ""}
              </div>
            </div>
            <button className="employee-signout-btn" onClick={handleLogout}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="employee-body">
        <aside id="employee-portal-sidebar" className={`employee-sidebar ${sidebarOpen ? "open" : ""}`}>
          <div className="employee-sidebar-header">
            <div className="employee-sidebar-brand">
              <FoundationLogo size={30}/>
              <span>GHHF Employee</span>
            </div>
            <button className="employee-sidebar-close" aria-label="Close navigation" onClick={closeSidebar}>
              <X size={20} />
            </button>
          </div>
          <nav className="employee-sidebar-nav">
            {EMPLOYEE_NAV_GROUPS.map((group) => (
              <div key={group.label} className="employee-sidebar-group">
                <div className="employee-sidebar-group-label">{group.label}</div>
                <ul className="employee-sidebar-items">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <button
                        className={`employee-sidebar-item ${activePage === item.id ? "active" : ""}`}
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
          <div className="employee-sidebar-footer">
            <button className="employee-sidebar-signout" onClick={handleLogout}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </aside>

        <main className={`employee-main ${sidebarOpen ? "shifted" : ""}`}>{renderActivePage()}</main>
      </div>
    </div>
  );
}

export default EmployeeDashboard;