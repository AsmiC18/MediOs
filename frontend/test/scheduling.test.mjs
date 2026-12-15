import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { appointmentFields, appointmentPayload, calendarWindow, dateKey, eventsForDay, navigateDate, resourcesForBranch } from "../src/features/scheduling/schedulingData.js";

test("calendar day bounds use IST independently of the computer's timezone", () => {
  const range = calendarWindow("2026-12-15", "day");
  assert.equal(range.startAt, "2026-12-14T18:30:00.000Z");
  assert.equal(range.endAt, "2026-12-15T18:30:00.000Z");
  assert.equal(dateKey("2026-12-14T20:00:00Z"), "2026-12-15");
});

test("weeks begin Monday and month navigation handles short months and year boundaries", () => {
  assert.equal(calendarWindow("2026-12-20", "week").days[0], "2026-12-14");
  const month = calendarWindow("2027-02-28", "month");
  assert.equal(month.days.length, 42); assert.equal(month.days[0], "2027-02-01");
  assert.equal(navigateDate("2026-12-31", "month", 1), "2027-01-01");
  assert.equal(navigateDate("2027-01-31", "month", 1), "2027-02-01");
});

test("day grouping retains simultaneous events and includes appointments spanning midnight", () => {
  const events = [{ id:"one", startAt:"2026-12-15T09:00:00+05:30", endAt:"2026-12-15T09:30:00+05:30" },
    { id:"two", startAt:"2026-12-15T09:00:00+05:30", endAt:"2026-12-15T09:30:00+05:30" },
    { id:"overnight", startAt:"2026-12-14T23:30:00+05:30", endAt:"2026-12-15T00:30:00+05:30" },
    { id:"boundary", startAt:"2026-12-14T23:00:00+05:30", endAt:"2026-12-15T00:00:00+05:30" }];
  assert.deepEqual(eventsForDay(events, "2026-12-15").map(event => event.id), ["one", "two", "overnight"]);
});

const form = { date:"2026-12-16", endDate:"2026-12-16", startTime:"10:00", endTime:"10:30", resourceIds:["doctor","room"], reason:" Checkup ", notes:"" };
const appointment = { startAt:"2026-12-16T04:30:00Z", endAt:"2026-12-16T05:00:00Z", resources:[{resourceId:"doctor"},{resourceId:"room"}], reason:"Checkup", notes:null };
test("booking payload converts IST input into UTC and never fabricates patient or resource IDs", () => {
  const body = appointmentPayload(form, { patientId:"real-patient", branchId:"branch" });
  assert.equal(body.startAt, "2026-12-16T04:30:00.000Z"); assert.equal(body.reason,"Checkup");
  assert.deepEqual(body.resourceIds,["doctor","room"]); assert.equal(body.patientId,"real-patient");
  assert.equal(body.branchId,"branch"); assert.equal("status" in body,false);
  assert.throws(() => appointmentPayload(form), /Select a patient/);
  assert.throws(() => appointmentPayload({...form,resourceIds:[]},{patientId:"patient"}), /active doctor/);
  assert.throws(() => appointmentPayload({...form,endTime:"09:00"},{patientId:"patient"}), /End time/);
});

test("unchanged edits omit scheduling fields and a notes edit does not reschedule", () => {
  assert.deepEqual(appointmentPayload({...form,resourceIds:["room","doctor"]},{original:appointment}),{});
  assert.deepEqual(appointmentPayload({...form,notes:"Changed"},{original:appointment}),{notes:"Changed"});
  assert.deepEqual(appointmentFields(appointment).resourceIds,["doctor","room"]);
});

test("resource choices exclude inactive and incompatible branches", () => {
  const resources=[{id:"global",status:"ACTIVE",branchId:null},{id:"a",status:"ACTIVE",branchId:"a"},
    {id:"b",status:"ACTIVE",branchId:"b"},{id:"inactive",status:"INACTIVE",branchId:null}];
  assert.deepEqual(resourcesForBranch(resources,"a").map(resource=>resource.id),["global","a"]);
  assert.deepEqual(resourcesForBranch(resources,"").map(resource=>resource.id),["global"]);
});

test("API client uses cancel endpoint, preserves filters and propagates failed writes once", async () => {
  const calls=[]; globalThis.__schedulingTestCalls=calls;
  const transport=`export async function authenticatedRequest(path, options) {
    globalThis.__schedulingTestCalls.push({path,options});
    if (path.endsWith('/conflict')) throw new Error('Scheduling conflict');
    return [];
  }`;
  const source=(await readFile(new URL("../src/services/schedulingService.js",import.meta.url),"utf8"))
    .replace('"./authService.js"',JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString("base64")}`));
  const {schedulingService:api}=await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  await api.appointments({startAt:"2026-12-15T00:00:00Z",endAt:"2026-12-16T00:00:00Z",status:"",branchId:"a"});
  const query=new URL(calls[0].path,"https://api.test").searchParams;
  assert.equal(query.get("branchId"),"a");assert.equal(query.has("status"),false);
  await api.cancel("appointment-id"); assert.equal(calls[1].options.method,"DELETE");
  await api.update("appointment-id",{status:"NO_SHOW"});assert.deepEqual(calls[2].options.body,{status:"NO_SHOW"});
  const before=calls.length;await assert.rejects(api.update("conflict",form),/Scheduling conflict/);assert.equal(calls.length,before+1);
});
