export const queueStates = ['WAITING', 'CALLED', 'IN_CONSULTATION', 'COMPLETED', 'NO_SHOW', 'CANCELLED'];
export const activeQueueStates = ['WAITING', 'CALLED', 'IN_CONSULTATION'];
export const queueActions = {
  WAITING: ['call', 'noShow', 'cancel'],
  CALLED: ['start', 'noShow', 'cancel'],
  IN_CONSULTATION: ['complete', 'noShow'],
  COMPLETED: [], NO_SHOW: [], CANCELLED: [],
};
export const actionLabels = { call: 'Call patient', start: 'Start consultation', complete: 'Complete consultation', noShow: 'Mark no-show', cancel: 'Cancel queue entry' };
export function linkedAppointmentChanged(entry) {
  return entry.appointment.status !== 'SCHEDULED' || entry.appointment.startAt.slice(0, 10) !== entry.queueDate.slice(0, 10);
}
export function actionsForEntry(entry) {
  return activeQueueStates.includes(entry.status) && linkedAppointmentChanged(entry) ? ['cancel'] : queueActions[entry.status] || [];
}
export function queueWindow(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new Error('Choose a valid queue date.');
  const startAt = `${date}T00:00:00.000Z`;
  return { startAt, endAt: new Date(Date.parse(startAt) + 86400000).toISOString() };
}
export function eligibleAppointments(appointments, entries, date) {
  const { startAt, endAt } = queueWindow(date);
  // Cancelled queue tokens are retained, but the scheduled appointment can check in again.
  const blocked = new Set(entries.filter(entry => entry.status !== 'CANCELLED').map(entry => entry.appointmentId));
  return appointments.filter(appointment => appointment.status === 'SCHEDULED' && Date.parse(appointment.startAt) >= Date.parse(startAt) && Date.parse(appointment.startAt) < Date.parse(endAt) && !blocked.has(appointment.id));
}
export function orderQueue(entries) {
  return [...entries].sort((a, b) => Number(b.priority === 'URGENT') - Number(a.priority === 'URGENT') || a.tokenNumber - b.tokenNumber);
}
export const resourceNames = appointment => appointment?.resources?.map(link => link.resource?.name).filter(Boolean).join(', ') || 'No resources recorded';
