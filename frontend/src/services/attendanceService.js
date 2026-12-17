import { authenticatedRequest } from './authService.js';
export const attendanceService = {
  list: (filters = {}) => authenticatedRequest(`/attendance?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null))}`),
  clockIn: () => authenticatedRequest('/attendance/clock-in', { method: 'POST', body: {} }),
  clockOut: () => authenticatedRequest('/attendance/clock-out', { method: 'POST' }),
};
