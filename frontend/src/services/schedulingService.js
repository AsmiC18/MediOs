import { authenticatedRequest } from "./authService.js";

const queryString = values => new URLSearchParams(Object.entries(values).filter(([,value]) => value !== "" && value !== undefined && value !== null)).toString();
const path = id => `/appointments/${encodeURIComponent(id)}`;
export const schedulingService = {
  appointments: filters => authenticatedRequest(`/appointments?${queryString(filters)}`),
  get: id => authenticatedRequest(path(id)),
  create: body => authenticatedRequest("/appointments", { method: "POST", body }),
  update: (id, body) => authenticatedRequest(path(id), { method: "PATCH", body }),
  cancel: id => authenticatedRequest(path(id), { method: "DELETE" }),
  resources: (filters = {}) => authenticatedRequest(`/resources?${queryString(filters)}`),
  createResource: body => authenticatedRequest("/resources", { method: "POST", body }),
};
