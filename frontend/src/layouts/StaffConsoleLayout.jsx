
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { requiredPermission } from "../routes/staffPermissions";
import { NavLink, Outlet } from "react-router-dom";

export default function StaffConsoleLayout() {
  const { user, logout, loading } = useAuth();
  const visible = item => user?.permissions?.includes(requiredPermission(item.path));
  const [departmentsOpen, setDepartmentsOpen] = useState(true);

  const navItems = [
    { label: "Dashboard", path: "/staff/dashboard" },
    { label: "Patients", path: "/staff/patients" },
    { label: "Scheduling", path: "/staff/scheduling" },
    { label: "Staff Roster", path: "/staff/scheduling/roster" },
    { label: "Staff Leave", path: "/staff/scheduling/leave" },
    { label: "Doctor Staff Links", path: "/staff/scheduling/providers" },
    { label: "WhatsApp", path: "/staff/whatsapp" },
    { label: "Billing", path: "/staff/billing" },
    { label: "Attendance", path: "/staff/attendance" },
    { label: "Insurance", path: "/staff/insurance" },
  ];

  const departments = [
    { label: "OPD", path: "/staff/departments/opd" },
    { label: "IPD", path: "/staff/departments/ipd" },
    { label: "Pharmacy", path: "/staff/departments/pharmacy" },
    { label: "Diagnostics", path: "/staff/departments/diagnostics" },
    { label: "Emergency", path: "/staff/departments/emergency" },
    { label: "Surgery", path: "/staff/departments/surgery" },
  ];

  const bottomNavItems = [
    { label: "Clinical Records", path: "/staff/clinical-records" },
    { label: "Follow-ups", path: "/staff/follow-up" },
    { label: "Reports", path: "/staff/reports" },
    { label: "Staff management", path: "/staff/settings/staff" },
    { label: "Settings", path: "/staff/settings/abdm" },
  ];

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h2>MediOS</h2>
          <span>Staff Console</span>
        </div>

        <nav className="sidebar-nav">
          {navItems.filter(visible).map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/staff/scheduling"}
              className={({ isActive }) => isActive ? "active" : ""}
            >
              {item.label}
            </NavLink>
          ))}

          {departments.some(visible) && <div className="sidebar-departments">
            <button
              type="button"
              className={`departments-toggle ${departmentsOpen ? "open" : ""}`}
              onClick={() => setDepartmentsOpen(!departmentsOpen)}
            >
              <span>Departments</span>
              <span className="department-arrow">
                {departmentsOpen ? "▾" : "▸"}
              </span>
            </button>

            {departmentsOpen && (
              <div className="department-submenu">
                {departments.filter(visible).map((department) => (
                  <NavLink
                    key={department.path}
                    to={department.path}
                    className={({ isActive }) => isActive ? "active" : ""}
                  >
                    {department.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>}

          {bottomNavItems.filter(visible).map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => isActive ? "active" : ""}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="main-area">
        <header className="navbar">
          <div className="navbar-left">
            <button className="branch-switcher">
              {user?.branchId ? `Branch ${user.branchId}` : "Hospital access"}
            </button>
          </div>

          <div className="navbar-right">
            <button className="notification-button">
              Notifications
            </button>

            <span className="staff-role">{user?.name}  -  {user?.role}</span>
            <button type="button" className="secondary-action" onClick={logout} disabled={loading}>Sign out</button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
