import { calendarWindow, dateKey, shiftDate, timeLabel } from "./schedulingData.js";
export const compatibleStaff = (staff, branchId) => staff.filter(person => person.status === "ACTIVE" && (!person.branchId || person.branchId === branchId));
export const localLeaveTime = iso => `${dateKey(iso)}T${timeLabel(iso)}`;
export function workforceQuery(kind, { from, to, branchId = "", status = "" }) {
  if (!from || !to || to < from) throw new Error("Choose a date range with the end on or after the start.");
  if (kind === "roster") return { fromDate: from, toDate: to, ...(branchId ? {branchId} : {}) };
  return { from: calendarWindow(from,"day").startAt, to: calendarWindow(to,"day").endAt, ...(branchId ? {branchId} : {}), ...(status ? {status} : {}) };
}
export function workforceForm(kind, record, from, context) {
  if (kind === "roster") return { date: record?.date?.slice(0,10) || from,
    shiftStartTime: record?.shiftStartTime || context?.workStartTime || "09:00",
    shiftEndTime: record?.shiftEndTime || context?.workEndTime || "17:00", notes: record?.notes || "" };
  return { startAt: record ? localLeaveTime(record.startAt) : `${from}T09:00`,
    endAt: record ? localLeaveTime(record.endAt) : `${from}T17:00`, reason: record?.reason || "" };
}
export function workforcePayload(kind, form, { userId, branchId = "", record } = {}) {
  if (!userId) throw new Error("Select a staff member from search results.");
  let body;
  if (kind === "roster") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.shiftStartTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.shiftEndTime) || form.shiftEndTime <= form.shiftStartTime) throw new Error("Choose a valid date and a shift ending after it starts. Overnight shifts are not supported.");
    body = { date: form.date, shiftStartTime: form.shiftStartTime, shiftEndTime: form.shiftEndTime, notes: form.notes.trim() };
  } else {
    const start = new Date(`${form.startAt}:00+05:30`), end = new Date(`${form.endAt}:00+05:30`);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error("Leave must end after it starts.");
    body = { startAt: start.toISOString(), endAt: end.toISOString(), reason: form.reason.trim() };
  }
  if (!record) return { ...body, userId, ...(branchId ? {branchId} : {}) };
  return Object.fromEntries(Object.entries(body).filter(([key,value]) => {
    if (key === "date") return value !== record.date.slice(0,10);
    if (key === "startAt" || key === "endAt") return form[key] !== localLeaveTime(record[key]);
    return value !== (record[key] || "");
  }));
}
export const defaultWorkforceRange = () => { const from = dateKey(); return { from, to: shiftDate(from,6), status: "" }; };
