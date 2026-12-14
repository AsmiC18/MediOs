import { authenticatedRequest } from "./authService.js";

const userPath = id => `/users/${encodeURIComponent(id)}`;
export const staffService = {
  list({ search = "", status = "", page = 1, limit = 20 } = {}) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search.trim()) query.set("search", search.trim());
    if (status) query.set("status", status);
    return authenticatedRequest(`/users?${query}`);
  },
  roles: () => authenticatedRequest("/roles"),
  branches: () => authenticatedRequest("/branches"),
  create({ name, email, phone, password, roleId, branchId }) {
    return authenticatedRequest("/users", {
      method: "POST",
      body: { name: name.trim(), email: email.trim(), password, roleId,
        ...(phone?.trim() ? { phone: phone.trim() } : {}), ...(branchId ? { branchId } : {}) },
    });
  },
  update(id, { name, email, phone }) {
    return authenticatedRequest(userPath(id), {
      method: "PATCH", body: { name: name.trim(), email: email.trim(), phone: phone.trim() },
    });
  },
  assignRole: (id, roleId) => authenticatedRequest(`${userPath(id)}/role`, { method: "PATCH", body: { roleId } }),
  assignBranch: (id, branchId) => authenticatedRequest(`${userPath(id)}/branch`, { method: "PATCH", body: { branchId: branchId || null } }),
  setStatus: (id, status) => authenticatedRequest(`${userPath(id)}/status`, { method: "PATCH", body: { status } }),
};
