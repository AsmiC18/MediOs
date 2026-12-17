export const bedStatuses = ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'];
export const bedTypes = ['GENERAL', 'PRIVATE', 'ICU', 'ISOLATION'];
export const priorities = ['EMERGENCY', 'URGENT', 'NORMAL'];
export const dispositions = ['DISCHARGED', 'ADMITTED', 'TRANSFERRED', 'LEFT_WITHOUT_BEING_SEEN'];
export const terminalVisits = [...dispositions, 'CANCELLED'];
export const label = value => value ? value.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase()) : 'Not recorded';
export const personName = person => person?.name || [person?.firstName, person?.lastName].filter(Boolean).join(' ') || 'Not recorded';
export const bedLabel = bed => bed ? `${bed.wardName} / ${bed.roomNumber} / ${bed.bedNumber}` : 'Awaiting bed';
export const instant = value => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const utcDay = () => new Date().toISOString().slice(0, 10);
export function dateRange(fromDate, toDate) {
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(fromDate) || !valid(toDate) || fromDate > toDate) throw new Error('Choose a valid date range.');
  return { fromDate, toDate };
}
export function availableBeds(beds, branchId) {
  return beds.filter(bed => bed.status === 'AVAILABLE' && bed.branchId === branchId);
}
export function triagePayload(form) {
  if (!priorities.includes(form.priority)) throw new Error('Choose a triage priority.');
  const result = { priority: form.priority };
  const ranges = { temperature: [30, 45], heartRate: [1, 300], respiratoryRate: [1, 100], systolicBp: [50, 300], diastolicBp: [30, 200], oxygenSaturation: [0, 100], painScore: [0, 10] };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (form[key] === '' || form[key] == null) continue;
    const number = Number(form[key]);
    if (!Number.isFinite(number) || number < min || number > max || (key !== 'temperature' && !Number.isInteger(number))) throw new Error(`Check ${label(key.replace(/([A-Z])/g, ' $1'))}.`);
    result[key] = number;
  }
  for (const key of ['consciousness', 'notes']) if (form[key]?.trim()) result[key] = form[key].trim();
  return result;
}
