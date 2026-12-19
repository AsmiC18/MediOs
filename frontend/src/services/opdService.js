import { authenticatedRequest } from './authService.js';

const path = id => `/opd/queue/${encodeURIComponent(id)}`;
export const opdService = {
  list(filters = {}) {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null));
    return authenticatedRequest(`/opd/queue?${query}`);
  },
  get: id => authenticatedRequest(path(id)),
  checkIn: appointmentId => authenticatedRequest('/opd/queue/check-in', { method: 'POST', body: { appointmentId } }),
  call: id => authenticatedRequest(`${path(id)}/call`, { method: 'POST' }),
  start: id => authenticatedRequest(`${path(id)}/start`, { method: 'POST' }),
  complete: id => authenticatedRequest(`${path(id)}/complete`, { method: 'POST' }),
  noShow: id => authenticatedRequest(`${path(id)}/no-show`, { method: 'POST' }),
  cancel: id => authenticatedRequest(`${path(id)}/cancel`, { method: 'POST' }),
  priority: (id, priority) => authenticatedRequest(`${path(id)}/priority`, { method: 'PATCH', body: { priority } }),
};
