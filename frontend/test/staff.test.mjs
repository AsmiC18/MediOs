import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function setup(handler = () => ({ data: [], meta: { total: 0 } })) {
  const calls = [];
  // Replace only the transport import; execute the actual staff service.
  const transport = `export async function authenticatedRequest(path, options) {
    return globalThis.__staffTestTransport(path, options);
  }`;
  const transportUrl = `data:text/javascript;base64,${Buffer.from(transport).toString("base64")}`;
  globalThis.__staffTestTransport = async (path, options) => { calls.push({ path, options }); return handler(path, options); };
  const source = (await readFile(new URL("../src/services/staffService.js", import.meta.url), "utf8"))
    .replace('"./authService.js"', JSON.stringify(transportUrl));
  const { staffService } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}#${crypto.randomUUID()}`);
  return { staffService, calls };
}

test("staff search encodes filters and server pagination", async () => {
  const { staffService, calls } = await setup();
  await staffService.list({ search: "  Nurse & doctor  ", status: "ACTIVE", page: 2, limit: 20 });
  const url = new URL(calls[0].path, "https://api.test");
  assert.equal(url.pathname, "/users");
  assert.equal(url.searchParams.get("search"), "Nurse & doctor");
  assert.equal(url.searchParams.get("status"), "ACTIVE");
  assert.equal(url.searchParams.get("page"), "2");
});

test("account creation sends only permitted fields and never stores the password", async () => {
  const { staffService, calls } = await setup();
  await staffService.create({ name: " Staff Member ", email: " staff@example.com ",
    password: "test-only-password", roleId: "role-id", phone: " ", branchId: "", hospitalId: "forged" });
  assert.deepEqual(calls[0], { path: "/users", options: { method: "POST", body: {
    name: "Staff Member", email: "staff@example.com", password: "test-only-password", roleId: "role-id",
  } } });
});

test("profile, role, branch and status are separate backend operations", async () => {
  const { staffService, calls } = await setup();
  await staffService.update("user-id", { name: " Staff ", email: "staff@example.com", phone: "", roleId: "ignored" });
  await staffService.assignRole("user-id", "new-role");
  await staffService.assignBranch("user-id", "");
  await staffService.setStatus("user-id", "INACTIVE");
  assert.deepEqual(calls.map(x => x.path), ["/users/user-id", "/users/user-id/role", "/users/user-id/branch", "/users/user-id/status"]);
  assert.deepEqual(calls[0].options.body, { name: "Staff", email: "staff@example.com", phone: "" });
  assert.deepEqual(calls[2].options.body, { branchId: null });
  assert.deepEqual(calls[3].options.body, { status: "INACTIVE" });
});

test("failed writes propagate the error and are not retried or replaced with mock data", async () => {
  const { staffService, calls } = await setup(() => { throw new Error("Email already registered"); });
  await assert.rejects(staffService.create({ name: "Staff", email: "duplicate@example.com", password: "test-only-password", roleId: "role" }), /Email already registered/);
  assert.equal(calls.length, 1);
});

test("staff lookups use the existing roles and branches endpoints", async () => {
  const { staffService, calls } = await setup();
  await staffService.roles(); await staffService.branches();
  assert.deepEqual(calls.map(x => x.path), ["/roles", "/branches"]);
});
