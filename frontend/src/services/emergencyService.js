import { authenticatedRequest } from './authService.js';
const path = id => `/emergency/visits/${encodeURIComponent(id)}`;
export const emergencyService = {
  list: (filters = {}) => authenticatedRequest(`/emergency/visits?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null))}`),
  get: id => authenticatedRequest(path(id)),
  history: id => authenticatedRequest(`${path(id)}/triage`),
  create: body => authenticatedRequest('/emergency/visits', { method: 'POST', body }),
  triage: (id, body) => authenticatedRequest(`${path(id)}/triage`, { method: 'POST', body }),
  startTreatment: id => authenticatedRequest(`${path(id)}/start-treatment`, { method: 'POST' }),
  disposition: (id, disposition) => authenticatedRequest(`${path(id)}/disposition`, { method: 'POST', body: { disposition } }),
  cancel: id => authenticatedRequest(`${path(id)}/cancel`, { method: 'POST' }),
  escalate: (id, reason) => authenticatedRequest(`${path(id)}/escalate`, { method: 'POST', body: { reason: reason.trim() } }),
};
