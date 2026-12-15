export const SCHEDULING_ZONE = "Asia/Kolkata";
export const statusLabel = value => ({ SCHEDULED: "Scheduled", COMPLETED: "Completed", CANCELLED: "Cancelled", NO_SHOW: "No-show" }[value] || value);
export const timeLabel = value => new Intl.DateTimeFormat("en-IN", { timeZone: SCHEDULING_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
export const dateLabel = date => new Intl.DateTimeFormat("en-IN", { timeZone: SCHEDULING_ZONE, day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00+05:30`));
export function dateKey(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: SCHEDULING_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const part = name => parts.find(part => part.type === name).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function shiftDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function calendarWindow(date, view) {
  let first = date, count = 1;
  if (view === "week") { const day = new Date(`${date}T12:00:00Z`).getUTCDay(); first = shiftDate(date, -((day + 6) % 7)); count = 7; }
  if (view === "month") { const monthStart = `${date.slice(0, 7)}-01`; const day = new Date(`${monthStart}T12:00:00Z`).getUTCDay(); first = shiftDate(monthStart, -((day + 6) % 7)); count = 42; }
  const days = Array.from({ length: count }, (_,index) => shiftDate(first, index));
  return { days, startAt: new Date(`${first}T00:00:00+05:30`).toISOString(), endAt: new Date(`${shiftDate(first, count)}T00:00:00+05:30`).toISOString() };
}
export function navigateDate(date, view, direction) {
  if (view !== "month") return shiftDate(date, direction * (view === "week" ? 7 : 1));
  const value = new Date(`${date.slice(0, 7)}-01T12:00:00Z`); value.setUTCMonth(value.getUTCMonth() + direction);
  return value.toISOString().slice(0, 10);
}
export function appointmentFields(appointment) {
  return { date: dateKey(appointment.startAt), startTime: timeLabel(appointment.startAt),
    endDate: dateKey(appointment.endAt), endTime: timeLabel(appointment.endAt),
    resourceIds: appointment.resources.map(link => link.resourceId), reason: appointment.reason || "", notes: appointment.notes || "" };
}
export function appointmentPayload(form, { patientId, branchId = "", original } = {}) {
  if (!patientId && !original) throw new Error("Select a patient from the search results.");
  if (!form.resourceIds.length) throw new Error("Select at least one active doctor, room or other resource.");
  const start = new Date(`${form.date}T${form.startTime}:00+05:30`);
  const end = new Date(`${form.endDate || form.date}T${form.endTime}:00+05:30`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error("End time must be after start time.");
  const body = { startAt: start.toISOString(), endAt: end.toISOString(), resourceIds: [...new Set(form.resourceIds)], reason: form.reason.trim(), notes: form.notes.trim() };
  if (!original) return { ...body, patientId, ...(branchId ? { branchId } : {}) };
  return Object.fromEntries(Object.entries(body).filter(([key,value]) => {
    if (key === "resourceIds") return JSON.stringify([...value].sort()) !== JSON.stringify(original.resources.map(link => link.resourceId).sort());
    if (key === "startAt" || key === "endAt") return Date.parse(value) !== Date.parse(original[key]);
    return value !== (original[key] || "");
  }));
}
export function resourcesForBranch(resources, branchId) {
  return resources.filter(resource => resource.status === "ACTIVE" && (!resource.branchId || resource.branchId === branchId));
}
export function eventsForDay(appointments, day) {
  const start = Date.parse(`${day}T00:00:00+05:30`), end = Date.parse(`${shiftDate(day, 1)}T00:00:00+05:30`);
  return appointments.filter(event => Date.parse(event.startAt) < end && Date.parse(event.endAt) > start);
}
