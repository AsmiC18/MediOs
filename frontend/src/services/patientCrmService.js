import { authenticatedRequest } from "./authService.js";

const path = id => `/patients/${encodeURIComponent(id)}`;
export const patientCrmService = {
  list({ search = "", isAtRisk = "", page = 1, limit = 20 } = {}) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search.trim()) query.set("search", search.trim());
    if (isAtRisk !== "") query.set("isAtRisk", String(isAtRisk));
    return authenticatedRequest(`/patients?${query}`);
  },
  get: id => authenticatedRequest(path(id)),
  create: body => authenticatedRequest("/patients", { method: "POST", body }),
  update: (id, body) => authenticatedRequest(path(id), { method: "PATCH", body }),
  history: id => authenticatedRequest(`${path(id)}/field-history`),
  timeline(id, page = 1) {
    return authenticatedRequest(`${path(id)}/timeline?${new URLSearchParams({ page: String(page), limit: "20" })}`);
  },
};
