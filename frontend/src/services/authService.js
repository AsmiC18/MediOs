import { ApiError, requestJson } from "./apiService.js";
const KEY = "medios_staff_session_v1";
let session = null, generation = 0, refreshFlight = null, restoreFlight = null;
const listeners = new Set();
const emit = user => listeners.forEach(listener => listener(user));
function persist() {
  try {
    if (session) sessionStorage.setItem(KEY, JSON.stringify({ refreshToken: session.refreshToken }));
    else sessionStorage.removeItem(KEY);
  } catch { /* Storage may be disabled; in-memory login still works. */ }
}
function clear() { generation++; session = null; persist(); emit(null); }
function tokens(data) {
  if (!data?.accessToken || !data.refreshToken || !(data.expiresIn > 0)) throw new ApiError("Invalid authentication response.");
  return { accessToken: data.accessToken, refreshToken: data.refreshToken, expiresAt: Date.now() + data.expiresIn * 1000 };
}
function profile(data) {
  if (!data?.id || !Array.isArray(data.permissions)) throw new ApiError("Invalid staff profile received.");
  return { ...data, role: typeof data.role === "string" ? data.role : data.role?.name || "Staff" };
}
async function refresh() {
  if (refreshFlight) return refreshFlight;
  const version = generation, currentToken = session?.refreshToken;
  if (!currentToken) throw new ApiError("Please sign in again.", 401);
  refreshFlight = (async () => {
    try {
      const data = await requestJson("/auth/refresh", { method: "POST", body: { refreshToken: currentToken } });
      if (version !== generation) {
        await requestJson("/auth/logout", { method: "POST", token: data.accessToken, body: { refreshToken: data.refreshToken } }).catch(() => {});
        throw new ApiError("Session changed. Please sign in again.", 401);
      }
      session = { ...session, ...tokens(data) }; persist(); return session.accessToken;
    } catch (error) { if (version === generation) clear(); throw error; }
    finally { refreshFlight = null; }
  })();
  return refreshFlight;
}
export async function authenticatedRequest(path, options = {}) {
  if (!session?.refreshToken) throw new ApiError("Please sign in again.", 401);
  if (!session.accessToken || session.expiresAt <= Date.now() + 10000) await refresh();
  const version = generation, token = session.accessToken;
  try { return await requestJson(path, { ...options, token }); }
  catch (error) {
    if (error.status !== 401 || version !== generation) throw error;
    if (session?.accessToken === token) await refresh();
    try { return await requestJson(path, { ...options, token: session?.accessToken }); }
    catch (retryError) { if (retryError.status === 401 && version === generation) clear(); throw retryError; }
  }
}
export const authService = {
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  async login(credentials) {
    const version = ++generation; session = null; persist();
    const received = tokens(await requestJson("/auth/login", { method: "POST", body: credentials }));
    try {
      const user = profile(await requestJson("/users/me", { token: received.accessToken }));
      if (version !== generation) throw new ApiError("Session changed. Please try again.");
      session = { ...received, user }; persist(); emit(user); return user;
    } catch (error) {
      await requestJson("/auth/logout", { method: "POST", token: received.accessToken, body: { refreshToken: received.refreshToken } }).catch(() => {});
      throw error;
    }
  },
  restore() {
    // StrictMode can mount twice; share the same restoration/rotation request.
    if (restoreFlight) return restoreFlight;
    restoreFlight = (async () => {
      if (!session) {
        try {
          const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
          if (typeof saved?.refreshToken === "string") session = { refreshToken: saved.refreshToken, expiresAt: 0 };
        } catch { clear(); }
      }
      if (!session?.refreshToken) return null;
      const version = generation;
      try {
        const user = profile(await authenticatedRequest("/users/me"));
        if (version !== generation || !session) return null;
        session.user = user; emit(user); return user;
      } catch (error) { if (version === generation) clear(); throw error; }
    })().finally(() => { restoreFlight = null; });
    return restoreFlight;
  },
  async logout() {
    if (refreshFlight) await refreshFlight.catch(() => {});
    // Refresh first if needed: logout requires an unexpired access token.
    if (session?.refreshToken && session.expiresAt <= Date.now() + 10000) await refresh().catch(() => {});
    const saved = session; clear();
    if (!saved?.refreshToken) return;
    try { await requestJson("/auth/logout", { method: "POST", token: saved.accessToken, body: { refreshToken: saved.refreshToken } }); }
    catch { throw new ApiError("Signed out locally, but the server could not confirm session revocation."); }
  },
};
