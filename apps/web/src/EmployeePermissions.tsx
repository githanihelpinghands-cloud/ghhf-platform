import React, { useState, useEffect } from "react";
import { ShieldCheck, LockKeyhole, List, CheckCircle2 } from "lucide-react";
import { employeeRequest, EMPLOYEE_TOKEN_KEY } from "./api";

export function EmployeePermissions() {
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadPermissions();
  }, []);

  async function loadPermissions() {
    try {
      const data = await employeeRequest("/api/employee/permissions");
      setPermissions(data.permissions || []);
    } catch (e) {
      console.error("Permissions load error:", e);
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="employee-loading">Loading permissions...</div>;

  return (
    <div className="employee-page">
      <div className="employee-page-header">
        <h1>My Permissions</h1>
        <p>View your authorized operations and access levels</p>
      </div>

      <div className="employee-section">
        <div className="employee-permissions-grid">
          {permissions.map((p: string) => (
            <div key={p} className="employee-permission-card">
              <ShieldCheck size={24} />
              <div className="employee-permission-name">{p}</div>
              <div className="employee-permission-status">
                <span className="employee-permission-active">Active</span>
              </div>
            </div>
          ))}
          {permissions.length === 0 && (
            <div className="employee-empty-state">
              <div className="employee-empty-icon">
                <ShieldCheck size={32} />
              </div>
              <div className="employee-activity-empty-title">No permissions assigned</div>
              <div className="employee-activity-empty-subtitle">Contact ADMIN to request permissions.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default EmployeePermissions;
