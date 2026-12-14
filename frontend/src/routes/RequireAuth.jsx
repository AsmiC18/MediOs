import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { landingPath, requiredPermission } from "./staffPermissions";
export default function RequireAuth({ children }) {
  const { user, initializing, logout, loading } = useAuth();
  const location = useLocation();
  if (initializing) return <p role="status">Checking your session…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (location.pathname === "/staff" || location.pathname === "/staff/") {
    const path = landingPath(user);
    if (path !== "/staff") return <Navigate to={path} replace />;
  }
  const permission = requiredPermission(location.pathname);
  if (!permission || !user.permissions.includes(permission)) return <section className="page-placeholder"><h1>Access unavailable</h1><p>Your account does not have access to this page. Contact your hospital administrator.</p><a href={landingPath(user)}>Return to your workspace</a><button onClick={logout} disabled={loading}>Sign out</button></section>;
  return children;
}
