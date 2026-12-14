import { test } from "node:test";
import assert from "node:assert/strict";
import { availableBranches, canAssignRole } from "../src/features/staffManagement/staffAccess.js";
import { landingPath, requiredPermission } from "../src/routes/staffPermissions.js";

test("staff navigation requires users:read and supports staff-only readers", () => {
  assert.equal(requiredPermission("/staff/settings/staff"), "users:read");
  assert.equal(landingPath({ permissions: ["users:read"] }), "/staff/settings/staff");
  assert.equal(requiredPermission("/staff/settings"), undefined);
});

test("role options cannot grant permissions absent from the current user's role", () => {
  const user = { permissions: ["users:read", "users:manage"] };
  assert.equal(canAssignRole({ permissionNames: ["users:read"] }, user), true);
  assert.equal(canAssignRole({ permissionNames: ["users:read", "roles:manage"] }, user), false);
  assert.equal(canAssignRole({}, user), false);
});

test("branch options exclude inactive and out-of-scope branches", () => {
  const branches = [{ id: "a", isActive: true }, { id: "b", isActive: true }, { id: "c", isActive: false }];
  assert.deepEqual(availableBranches(branches, { branchId: "a" }).map(x => x.id), ["a"]);
  assert.deepEqual(availableBranches(branches, { branchId: null }).map(x => x.id), ["a", "b"]);
});
