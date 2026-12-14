import React, { createContext, useContext, useEffect, useState } from "react";
import { authService } from "../services/authService";
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [sessionError, setSessionError] = useState("");
  useEffect(() => {
    let active = true;
    const unsubscribe = authService.subscribe(setUser);
    authService.restore().catch(error => { if (active) setSessionError(error.message); })
      .finally(() => { if (active) setInitializing(false); });
    return () => { active = false; unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!user) return;
    let active = true;
    const check = () => {
      if (document.visibilityState === "hidden") return;
      authService.restore().catch(error => { if (active) setSessionError(error.message); });
    };
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [user?.id]);
  const login = async credentials => {
    setLoading(true); setSessionError("");
    try { return await authService.login(credentials); }
    finally { setLoading(false); }
  };
  const logout = async () => {
    setLoading(true); setSessionError("");
    try { await authService.logout(); }
    catch (error) { setSessionError(error.message); }
    finally { setLoading(false); }
  };
  return <AuthContext.Provider value={{ user, login, logout, loading, initializing, sessionError, isAuthenticated: !!user }}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
