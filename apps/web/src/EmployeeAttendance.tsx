import React, { useState, useEffect, useMemo } from "react";
import { Camera, Clock, Activity, TrendingUp, CalendarDays, History } from "lucide-react";
import { employeeRequest } from "./api";
import "./EmployeeDashboard.css";

export async function captureAttendance(photo: File) {
  const location = await new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      resolve,
      () => reject(new Error("Location is unavailable. Enable location access and try again.")),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  );
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The photograph could not be read."));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(photo);
  });
  const { latitude, longitude, accuracy } = location.coords;
  return { photo: data, latitude, longitude, accuracy };
}

interface AttendanceRecord {
  id: string;
  attendance_date: string;
  check_in: string | null;
  check_out: string | null;
  attendance_status: string;
  calculated_work_minutes: number | null;
  calculated_overtime_minutes: number | null;
  geofence_passed: boolean | null;
  authorized_location_id: string | null;
  verification_actor_id: string | null;
}

interface LeaveRecord {
  start_date: string;
  end_date: string;
  requested_duration: string;
}

const indiaDate = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"});
const clock = new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"});
const duration = (minutes: number | null) => minutes == null ? "—" : Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";

function monthRange(month: string) {
  const [year, number] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  return {start:month+"-01",end};
}

export function EmployeeAttendance({activeTab="my-attendance",onTabChange}: {
  activeTab?: string;
  onTabChange: (tab: string) => void;
}) {
  const [attendance,setAttendance]=useState<AttendanceRecord[]>([]);
  const [approvedLeave,setApprovedLeave]=useState<LeaveRecord[]>([]);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [revision,setRevision]=useState(0);
  const [submission,setSubmission]=useState("");
  const [submitting,setSubmitting]=useState(false);
  const today=indiaDate.format(new Date());
  const [month,setMonth]=useState(today.slice(0,7));
  const [range,setDateRange]=useState({
    start:indiaDate.format(new Date(Date.now()-30*86400000)),end:today
  });
  const dateRange=activeTab==="monthly-attendance-report"?monthRange(month):range;
  const {start,end}=dateRange;
  const todaysAttendance=attendance.filter(record=>record.attendance_date===today);
  const overtimeRecords=attendance.filter(record=>record.verification_actor_id&&(record.calculated_overtime_minutes??0)>0);

  useEffect(()=>{
    const controller=new AbortController();
    setLoadError("");
    if(!start||!end||start>end){
      setAttendance([]);
      setApprovedLeave([]);
      setLoading(false);
      setLoadError("Select a start date on or before the end date.");
      return;
    }
    setLoading(true);
    const query=new URLSearchParams({startDate:start,endDate:end});
    void employeeRequest<{attendance:AttendanceRecord[];approvedLeave:LeaveRecord[]}>(
      "/employee/attendance/history?"+query,{signal:controller.signal}
    ).then(data=>{
      setAttendance(data.attendance.map(row=>({...row,attendance_date:row.attendance_date.slice(0,10)})));
      setApprovedLeave(data.approvedLeave);
    }).catch(error=>{
      if(!controller.signal.aborted){
        setAttendance([]);
        setApprovedLeave([]);
        setLoadError(error instanceof Error?error.message:"Unable to load attendance.");
      }
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[start,end,revision]);

  const stats=useMemo(()=>{
    const present=attendance.filter(row=>row.attendance_status==="present").length;
    const late=attendance.filter(row=>row.attendance_status==="late").length;
    const absent=attendance.filter(row=>row.attendance_status==="absent").length;
    const verified=attendance.filter(row=>row.verification_actor_id);
    return {present,late,absent,total:attendance.length,workingDays:present+late,
      totalWorkMinutes:verified.reduce((sum,row)=>sum+(row.calculated_work_minutes??0),0),
      totalOvertimeMinutes:verified.reduce((sum,row)=>sum+(row.calculated_overtime_minutes??0),0)
    };
  },[attendance]);

  async function submitAttendance(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const formData = new FormData(form);
    const photo = formData.get("photo");
    if (!(photo instanceof File) || photo.size > 4 * 1024 * 1024) {
      setSubmission("Select a JPEG or PNG up to 4 MiB.");
      return;
    }
    setSubmitting(true);
    setSubmission("");
    try {
      await employeeRequest("/employee/attendance/submit", {
        method: "POST",
        body: JSON.stringify({ event: formData.get("event"), ...await captureAttendance(photo) }),
      });
      setRevision(value=>value+1);
      form.reset();
      setSubmission("Attendance evidence recorded for review.");
    } catch (error) {
      setSubmission(error instanceof Error ? error.message : "Attendance submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  

  const tabs = [
    { id: "submit-attendance", label: "Submit Attendance", icon: Camera },
    { id: "my-attendance", label: "My Attendance", icon: Clock },
    { id: "attendance-history", label: "Attendance History", icon: History },
    { id: "working-hours", label: "Working Hours", icon: Activity },
    { id: "overtime-records", label: "Overtime Records", icon: TrendingUp },
    { id: "monthly-attendance-report", label: "Monthly Report", icon: CalendarDays },
  ];

  const renderContent = () => {
    switch (activeTab) {
      case "submit-attendance":
        return (
          <div className="employee-page">
            <div className="employee-page-header">
              <h1>Submit Attendance Evidence</h1>
              <p>Record your daily attendance with photo and GPS evidence.</p>
            </div>
            <div className="employee-section">
              <h2>Check In / Check Out</h2>
              <form onSubmit={submitAttendance} className="employee-attendance-form">
                <label>
                  Attendance event
                  <select name="event" required>
                    <option value="check_in">Check in</option>
                    <option value="check_out">Check out</option>
                  </select>
                </label>
                <label>
                  Photograph
                  <input type="file" name="photo" accept="image/jpeg,image/png" capture="environment" required />
                </label>
                <button type="submit" className="employee-btn-primary" disabled={submitting}>
                  {submitting ? "Submitting…" : "Submit attendance evidence"}
                </button>
                {submission && <p role="status">{submission}</p>}
              </form>
            </div>
            <div className="employee-section">
              <h2>Requirements</h2>
              <ul>
                <li>Photo capture (JPEG/PNG, max 4 MB)</li>
                <li>GPS location with high accuracy</li>
                <li>Locations outside an authorized geofence are sent for exception review</li>
                <li>One check-in and one check-out per day</li>
              </ul>
            </div>
          </div>
        );

      case "my-attendance":
        return (
          <div className="employee-page">
            <div className="employee-page-header">
              <h1>My Attendance</h1>
              <p>Current attendance status and today's record.</p>
            </div>
            <div className="employee-section">
              <h2>Today's Attendance</h2>
              {todaysAttendance.length > 0 ? (
                <div className="employee-attendance-today">
                  {todaysAttendance.map((a) => (
                    <div key={a.id} className="employee-attendance-card">
                      <div className="employee-attendance-card-header">
                        <div className="employee-attendance-date">{a.attendance_date}</div>
                        <span className={`status-badge ${a.attendance_status}`}>{a.attendance_status}</span>
                      </div>
                      <div className="employee-attendance-details-grid">
                        <div className="employee-attendance-detail">
                          <div className="employee-attendance-detail-label">Check-in</div>
                          <div className="employee-attendance-detail-value">
                            {a.check_in ? clock.format(new Date(a.check_in)) : "—"}
                          </div>
                        </div>
                        <div className="employee-attendance-detail">
                          <div className="employee-attendance-detail-label">Check-out</div>
                          <div className="employee-attendance-detail-value">
                            {a.check_out ? clock.format(new Date(a.check_out)) : "—"}
                          </div>
                        </div>
                        <div className="employee-attendance-detail">
                          <div className="employee-attendance-detail-label">Working Hours</div>
                          <div className="employee-attendance-detail-value">
                            {duration(a.calculated_work_minutes)}
                          </div>
                        </div>
                        <div className="employee-attendance-detail">
                          <div className="employee-attendance-detail-label">Overtime</div>
                          <div className="employee-attendance-detail-value">
                            {duration(a.calculated_overtime_minutes)}
                          </div>
                        </div>
                        <div className="employee-attendance-detail">
                          <div className="employee-attendance-detail-label">Geofence</div>
                          <div className="employee-attendance-detail-value">
                            {a.geofence_passed === null ? "—" : a.geofence_passed ? <span className="status-badge present">Passed</span> : <span className="status-badge exception_review">Exception</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No attendance recorded for today.</p>
              )}
            </div>
            <div className="employee-section">
              <h2>Quick Stats</h2>
              {stats && (
                <div className="employee-stats-grid">
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.present}</div>
                    <div className="employee-stat-label">Present</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.absent}</div>
                    <div className="employee-stat-label">Absent</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.late}</div>
                    <div className="employee-stat-label">Late</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalWorkMinutes)}</div>
                    <div className="employee-stat-label">Total Work Hours</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalOvertimeMinutes)}</div>
                    <div className="employee-stat-label">Total Overtime</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.workingDays}</div>
                    <div className="employee-stat-label">Working Days</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );

      case "attendance-history":
        return (
          <div className="employee-page">
            <div className="employee-page-header">
              <h1>Attendance History</h1>
              <p>View your historical attendance records.</p>
            </div>
            <div className="employee-section">
              <div className="employee-filters">
                <label>
                  From
                  <input type="date" value={dateRange.start} onChange={(e) => setDateRange({ ...range, start: e.target.value })} />
                </label>
                <label>
                  To
                  <input type="date" value={dateRange.end} onChange={(e) => setDateRange({ ...range, end: e.target.value })} />
                </label>
              </div>
            </div>
            <div className="employee-section">
              <h2>Records</h2>
              <div className="employee-table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Check-in</th>
                      <th>Check-out</th>
                      <th>Status</th>
                      <th>Work Hours</th>
                      <th>Overtime</th>
                      <th>Geofence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((a: AttendanceRecord) => (
                      <tr key={a.id}>
                        <td>{a.attendance_date}</td>
                        <td>{a.check_in ? clock.format(new Date(a.check_in)) : "—"}</td>
                        <td>{a.check_out ? clock.format(new Date(a.check_out)) : "—"}</td>
                        <td><span className={`status-badge ${a.attendance_status}`}>{a.attendance_status}</span></td>
                        <td>{duration(a.calculated_work_minutes)}</td>
                        <td>{duration(a.calculated_overtime_minutes)}</td>
                        <td>{a.geofence_passed === null ? "—" : a.geofence_passed ? <span className="status-badge present">Passed</span> : <span className="status-badge exception_review">Exception</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {attendance.length === 0 && <p>No attendance records for the selected period.</p>}
              </div>
            </div>
            {approvedLeave.length > 0 && (
              <section className="employee-section">
                <h2>Approved Leave in This Period</h2>
                <ul>
                  {approvedLeave.map((leave) => (
                    <li key={leave.start_date}>{leave.start_date} to {leave.end_date} · {leave.requested_duration} approved days</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        );

      case "working-hours":
        return (
          <div className="employee-page">
            <div className="employee-page-header">
              <h1>Working Hours</h1>
              <p>Detailed breakdown of your working hours and patterns.</p>
            </div>
            <div className="employee-section">
              <div className="employee-filters">
                <label>
                  From
                  <input type="date" value={dateRange.start} onChange={(e) => setDateRange({ ...range, start: e.target.value })} />
                </label>
                <label>
                  To
                  <input type="date" value={dateRange.end} onChange={(e) => setDateRange({ ...range, end: e.target.value })} />
                </label>
              </div>
            </div>
            <div className="employee-section">
              <h2>Daily Working Hours</h2>
              {stats && (
                <div className="employee-stats-grid">
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalWorkMinutes)}</div>
                    <div className="employee-stat-label">Total Work Time</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalOvertimeMinutes)}</div>
                    <div className="employee-stat-label">Total Overtime</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.workingDays}</div>
                    <div className="employee-stat-label">Days Worked</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.workingDays > 0 ? duration(Math.round(stats.totalWorkMinutes / stats.workingDays)) : "0h 0m"}</div>
                    <div className="employee-stat-label">Avg. Daily Hours</div>
                  </div>
                </div>
              )}
            </div>
            <div className="employee-section">
              <h2>Daily Breakdown</h2>
              <div className="employee-table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Check-in</th>
                      <th>Check-out</th>
                      <th>Work Hours</th>
                      <th>Overtime</th>
                      <th>Scheduled</th>
                      <th>Breaks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((a: AttendanceRecord) => (
                      <tr key={a.id}>
                        <td>{a.attendance_date}</td>
                        <td><span className={`status-badge ${a.attendance_status}`}>{a.attendance_status}</span></td>
                        <td>{a.check_in ? clock.format(new Date(a.check_in)) : "—"}</td>
                        <td>{a.check_out ? clock.format(new Date(a.check_out)) : "—"}</td>
                        <td>{duration(a.calculated_work_minutes)}</td>
                        <td>{duration(a.calculated_overtime_minutes)}</td>
                        <td>—</td>
                        <td>—</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {attendance.length === 0 && <p>No records for the selected period.</p>}
              </div>
            </div>
          </div>
        );

      case "overtime-records":
        return (
          <div className="employee-page">
            <div className="employee-page-header">
              <h1>Overtime Records</h1>
              <p>View your overtime hours and details.</p>
            </div>
            <div className="employee-section">
              <div className="employee-filters">
                <label>
                  From
                  <input type="date" value={dateRange.start} onChange={(e) => setDateRange({ ...range, start: e.target.value })} />
                </label>
                <label>
                  To
                  <input type="date" value={dateRange.end} onChange={(e) => setDateRange({ ...range, end: e.target.value })} />
                </label>
              </div>
            </div>
            <div className="employee-section">
              <h2>Overtime Summary</h2>
              {stats && (
                <div className="employee-stats-grid">
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalOvertimeMinutes)}</div>
                    <div className="employee-stat-label">Total Overtime</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{overtimeRecords.length}</div>
                    <div className="employee-stat-label">Days with Overtime</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{overtimeRecords.length > 0 ? duration(Math.round(stats.totalOvertimeMinutes / overtimeRecords.length)) : "0h 0m"}</div>
                    <div className="employee-stat-label">Avg. Overtime/Day</div>
                  </div>
                </div>
              )}
            </div>
            <div className="employee-section">
              <h2>Overtime Details</h2>
              <div className="employee-table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Check-out</th>
                      <th>Overtime</th>
                      <th>Geofence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overtimeRecords
                      .map((a: AttendanceRecord) => (
                        <tr key={a.id}>
                          <td>{a.attendance_date}</td>
                          <td><span className={`status-badge ${a.attendance_status}`}>{a.attendance_status}</span></td>
                          <td>{a.check_out ? clock.format(new Date(a.check_out)) : "—"}</td>
                          <td>{duration(a.calculated_overtime_minutes)}</td>
                          <td>{a.geofence_passed === null ? "—" : a.geofence_passed ? <span className="status-badge present">Passed</span> : <span className="status-badge exception_review">Exception</span>}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {overtimeRecords.length === 0 && <p>No overtime records for the selected period.</p>}
              </div>
            </div>
          </div>
        );

      case "monthly-attendance-report":
        return (
          <div className="employee-page">
            <div className="employee-page-header">
              <h1>Monthly Attendance Report</h1>
              <p>Comprehensive monthly attendance summary and analytics.</p>
            </div>
            <div className="employee-section">
              <div className="employee-filters">
                <label>
                  Month
                  <input type="month" value={month} onChange={event=>{if(event.target.value)setMonth(event.target.value);}} />
                </label>
              </div>
            </div>
            {stats && (
              <div className="employee-section">
                <h2>Monthly Summary</h2>
                <div className="employee-stats-grid">
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.present}</div>
                    <div className="employee-stat-label">Days Present</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.absent}</div>
                    <div className="employee-stat-label">Days Absent</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.late}</div>
                    <div className="employee-stat-label">Days Late</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalWorkMinutes)}</div>
                    <div className="employee-stat-label">Total Work Hours</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{duration(stats.totalOvertimeMinutes)}</div>
                    <div className="employee-stat-label">Total Overtime</div>
                  </div>
                  <div className="employee-stat-card">
                    <div className="employee-stat-value">{stats.total > 0 ? Math.round((stats.present / stats.total) * 100) : 0}%</div>
                    <div className="employee-stat-label">Attendance Rate</div>
                  </div>
                </div>
              </div>
            )}
            <div className="employee-section">
              <h2>Daily Records</h2>
              <div className="employee-table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Status</th>
                      <th>Check-in</th>
                      <th>Check-out</th>
                      <th>Work Hours</th>
                      <th>Overtime</th>
                      <th>Geofence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((a: AttendanceRecord) => (
                      <tr key={a.id}>
                        <td>{a.attendance_date}</td>
                        <td><span className={`status-badge ${a.attendance_status}`}>{a.attendance_status}</span></td>
                        <td>{a.check_in ? clock.format(new Date(a.check_in)) : "—"}</td>
                        <td>{a.check_out ? clock.format(new Date(a.check_out)) : "—"}</td>
                        <td>{duration(a.calculated_work_minutes)}</td>
                        <td>{duration(a.calculated_overtime_minutes)}</td>
                        <td>{a.geofence_passed === null ? "—" : a.geofence_passed ? <span className="status-badge present">Passed</span> : <span className="status-badge exception_review">Exception</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {attendance.length === 0 && <p>No records for the selected month.</p>}
              </div>
            </div>
          </div>
        );

      default:
        return <div className="employee-page"><p>Select a tab to view attendance information.</p></div>;
    }
  };

  return (
    <div className="employee-attendance-container">
      <div className="employee-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`employee-tab ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => onTabChange(tab.id)}
            aria-pressed={activeTab === tab.id}
          >
            <tab.icon size={16} />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>
      <div className="employee-tab-content">{loadError&&<p role="alert" className="employee-error">{loadError}</p>}{loading?<p role="status" className="employee-loading">Loading attendance…</p>:renderContent()}</div>
    </div>
  );
}

export default EmployeeAttendance;