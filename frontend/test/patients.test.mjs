import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ageLabel, patientFormValues, patientPayload } from "../src/features/patientCrm/patientData.js";

const patient = { id: "patient-id", firstName: "Test", lastName: "Patient", phone: "+919876543210", email: "test@example.test",
  dateOfBirth: "2000-06-15T00:00:00.000Z", gender: "FEMALE", allergies: ["Latex"], chronicConditions: [], emergencyContacts: [] };

test("registration payload uses real schema fields without guessing date of birth from age", () => {
  const form = { ...patientFormValues(), firstName: " Test ", phone: "9876543210", allergies: "Latex, Latex, Penicillin, " };
  const body = patientPayload(form, { branchId: "branch-id" });
  assert.equal(body.firstName, "Test"); assert.equal(body.branchId, "branch-id");
  assert.deepEqual(body.allergies, ["Latex", "Penicillin"]);
  assert.equal("dateOfBirth" in body, false); assert.equal("age" in body, false); assert.equal("address" in body, false);
});

test("editing sends only changed fields and explicitly clears optional demographics", () => {
  const form = patientFormValues(patient);
  assert.deepEqual(patientPayload(form, { creating: false, original: patient }), {});
  form.email = ""; form.dateOfBirth = ""; form.gender = ""; form.allergies = "";
  assert.deepEqual(patientPayload(form, { creating: false, original: patient }), { email: null, dateOfBirth: null, gender: null, allergies: [] });
});

test("all emergency contacts survive an unrelated edit", () => {
  const original = { ...patient, emergencyContacts: [{ name: "Contact One", phone: "123", relationship: "Sibling" }, { name: "Contact Two", phone: "456" }] };
  const form = patientFormValues(original); form.lastName = "Changed";
  assert.deepEqual(patientPayload(form, { creating: false, original }), { lastName: "Changed" });
});

test("invalid phone numbers, future birth dates and incomplete contacts are rejected before submission", () => {
  const form = patientFormValues(patient);
  assert.throws(() => patientPayload({ ...form, phone: "123" }), /Indian mobile/);
  assert.throws(() => patientPayload({ ...form, dateOfBirth: "2999-01-01" }), /future/);
  assert.throws(() => patientPayload({ ...form, emergencyContacts: [{ name: "", phone: "123" }] }), /contact/);
});

test("age calculation handles birthdays, infants and unknown dates", () => {
  assert.equal(ageLabel("2000-06-15", new Date(2026, 5, 14)), "25");
  assert.equal(ageLabel("2000-06-15", new Date(2026, 5, 15)), "26");
  assert.equal(ageLabel("2026-01-01", new Date(2026, 5, 15)), "0");
  assert.equal(ageLabel(null), "Not recorded");
});

test("patient API requests preserve pagination, false filters and backend errors", async () => {
  const calls = [];
  const transport = `export async function authenticatedRequest(path, options) {
    globalThis.__patientCalls.push({path, options});
    if (path.endsWith('/missing')) throw new Error('Patient not found');
    return {data: [], meta: {total: 0}};
  }`;
  globalThis.__patientCalls = calls;
  const source = (await readFile(new URL("../src/services/patientCrmService.js", import.meta.url), "utf8"))
    .replace('"./authService.js"', JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString("base64")}`));
  const { patientCrmService: api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  await api.list({ search: " Test Patient ", isAtRisk: false, page: 2 });
  const query = new URL(calls[0].path, "https://api.test").searchParams;
  assert.equal(query.get("search"), "Test Patient"); assert.equal(query.get("isAtRisk"), "false"); assert.equal(query.get("page"), "2");
  await api.create({ firstName: "Test", phone: "9876543210" });
  await api.update("patient-id", { allergies: [] }); await api.history("patient-id"); await api.timeline("patient-id", 2);
  assert.equal(calls[1].options.method, "POST"); assert.equal(calls[2].options.method, "PATCH");
  assert.equal(calls[3].path, "/patients/patient-id/field-history"); assert.equal(calls[4].path, "/patients/patient-id/timeline?page=2&limit=20");
  await assert.rejects(api.get("missing"), /Patient not found/);
});
