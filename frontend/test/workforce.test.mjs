import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compatibleStaff, workforceForm, workforcePayload, workforceQuery } from "../src/features/scheduling/workforceData.js";
import { landingPath, requiredPermission } from "../src/routes/staffPermissions.js";

test("roster and leave routes use their own permissions before the scheduling prefix",()=>{
  assert.equal(requiredPermission("/staff/scheduling/roster"),"roster:read");
  assert.equal(requiredPermission("/staff/scheduling/leave"),"leave:read");
  assert.equal(requiredPermission("/staff/scheduling/providers"),"scheduling:read");
  assert.equal(landingPath({permissions:["leave:read"]}),"/staff/scheduling/leave");
});
test("staff choices exclude inactive accounts and incompatible branch assignments",()=>{
  const people=[{id:"global",status:"ACTIVE",branchId:null},{id:"a",status:"ACTIVE",branchId:"a"},{id:"b",status:"ACTIVE",branchId:"b"},{id:"inactive",status:"INACTIVE"}];
  assert.deepEqual(compatibleStaff(people,"a").map(p=>p.id),["global","a"]);
  assert.deepEqual(compatibleStaff(people,"").map(p=>p.id),["global"]);
});
test("rosters preserve wall-clock shift times while leave instants convert from IST",()=>{
  const shift=workforcePayload("roster",{date:"2026-12-16",shiftStartTime:"09:00",shiftEndTime:"17:00",notes:" Test "},{userId:"staff",branchId:"branch"});
  assert.equal(shift.date,"2026-12-16");assert.equal(shift.shiftStartTime,"09:00");assert.equal(shift.notes,"Test");
  const leave=workforcePayload("leave",{startAt:"2026-12-16T09:00",endAt:"2026-12-16T17:00",reason:"Test"},{userId:"staff"});
  assert.equal(leave.startAt,"2026-12-16T03:30:00.000Z");assert.equal(leave.endAt,"2026-12-16T11:30:00.000Z");
  assert.equal("status" in leave,false);
});
test("editing notes/reason does not change staff, branch, shift or existing second precision",()=>{
  const record={userId:"staff",date:"2026-12-16T00:00:00Z",shiftStartTime:"09:00",shiftEndTime:"17:00",notes:"Old"};
  const form=workforceForm("roster",record);form.notes="New";
  assert.deepEqual(workforcePayload("roster",form,{record,userId:"staff"}),{notes:"New"});
  const leave={startAt:"2026-12-16T03:30:45Z",endAt:"2026-12-16T11:30:45Z",reason:"Old"};
  const edit=workforceForm("leave",leave);edit.reason="New";
  assert.deepEqual(workforcePayload("leave",edit,{record:leave,userId:"staff"}),{reason:"New"});
});
test("invalid shifts, intervals and date filters fail before a write",()=>{
  assert.throws(()=>workforcePayload("roster",{date:"2026-12-16",shiftStartTime:"17:00",shiftEndTime:"09:00",notes:""},{userId:"staff"}),/Overnight/);
  assert.throws(()=>workforcePayload("leave",{startAt:"2026-12-16T17:00",endAt:"2026-12-16T09:00",reason:""},{userId:"staff"}),/end after/);
  assert.throws(()=>workforceQuery("roster",{from:"2026-12-17",to:"2026-12-16"}),/date range/);
  assert.equal(workforceQuery("leave",{from:"2026-12-16",to:"2026-12-16",status:"ACTIVE"}).to,"2026-12-16T18:30:00.000Z");
});
test("workforce client uses explicit link/unlink, cancellation and roster removal contracts",async()=>{
  const calls=[];globalThis.__workforceCalls=calls;
  const transport=`export async function authenticatedRequest(path,options){globalThis.__workforceCalls.push({path,options});if(path.endsWith('/conflict'))throw new Error('Conflict');return [];}`;
  const source=(await readFile(new URL("../src/services/workforceService.js",import.meta.url),"utf8"))
    .replace('"./authService.js"',JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString("base64")}`));
  const {workforceService:api}=await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  await api.linkStaff("resource","staff");await api.linkStaff("resource",null);await api.cancelLeave("leave");await api.removeRoster("roster");await api.context("branch");
  assert.deepEqual(calls[0],{path:"/resources/resource/staff",options:{method:"PATCH",body:{userId:"staff"}}});
  assert.deepEqual(calls[1].options.body,{userId:null});assert.equal(calls[2].path,"/leaves/leave/cancel");assert.equal(calls[2].options.method,"POST");
  assert.equal(calls[3].options.method,"DELETE");assert.equal(calls[4].path,"/roster-entries/calendar-context?branchId=branch");
  const before=calls.length;await assert.rejects(api.update("roster","conflict",{}),/Conflict/);assert.equal(calls.length,before+1);
});
