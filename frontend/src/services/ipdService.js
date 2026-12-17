import { authenticatedRequest } from './authService.js';
const query = filters => new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null)).toString();
const bed = id => `/ipd/beds/${encodeURIComponent(id)}`;
const admission = id => `/ipd/admissions/${encodeURIComponent(id)}`;
export const ipdService = {
  beds: (filters = {}) => authenticatedRequest(`/ipd/beds?${query(filters)}`),
  admissions: (filters = {}) => authenticatedRequest(`/ipd/admissions?${query(filters)}`),
  getAdmission: id => authenticatedRequest(admission(id)),
  createBed: body => authenticatedRequest('/ipd/beds', { method: 'POST', body }),
  updateBed: (id, body) => authenticatedRequest(bed(id), { method: 'PATCH', body }),
  createAdmission: body => authenticatedRequest('/ipd/admissions', { method: 'POST', body }),
  allocate: (id, bedId) => authenticatedRequest(`${admission(id)}/bed`, { method: 'POST', body: { bedId } }),
  transfer: (id, newBedId, reason) => authenticatedRequest(`${admission(id)}/transfer`, { method: 'POST', body: { newBedId, ...(reason?.trim() ? { reason: reason.trim() } : {}) } }),
  discharge: id => authenticatedRequest(`${admission(id)}/discharge`, { method: 'POST' }),
  cancel: id => authenticatedRequest(`${admission(id)}/cancel`, { method: 'POST' }),
};
