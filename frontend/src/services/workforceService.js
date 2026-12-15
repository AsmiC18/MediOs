import { authenticatedRequest } from "./authService.js";
const query = filters => new URLSearchParams(Object.entries(filters).filter(([,value]) => value !== "" && value !== undefined && value !== null)).toString();
const route = kind => kind === "roster" ? "/roster-entries" : "/leaves";
export const workforceService = {
  list: (kind, filters) => authenticatedRequest(`${route(kind)}?${query(filters)}`),
  create: (kind, body) => authenticatedRequest(route(kind), { method: "POST", body }),
  update: (kind, id, body) => authenticatedRequest(`${route(kind)}/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  removeRoster: id => authenticatedRequest(`/roster-entries/${encodeURIComponent(id)}`, { method: "DELETE" }),
  cancelLeave: id => authenticatedRequest(`/leaves/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  context: branchId => authenticatedRequest(`/roster-entries/calendar-context?${query({branchId})}`),
  linkStaff: (resourceId, userId) => authenticatedRequest(`/resources/${encodeURIComponent(resourceId)}/staff`, { method: "PATCH", body: { userId: userId || null } }),
};
