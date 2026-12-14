export const staffPermissions = [
  ["/staff/patients/new", "patients:create"],
  ["/staff/patients", "patients:read"],
  ["/staff/dashboard", "reports:read"],
  ["/staff/scheduling", "scheduling:read"],
  ["/staff/billing", "billing:read"],
  ["/staff/attendance", "attendance:read"],
  ["/staff/insurance", "insurance:read"],
  ["/staff/departments/opd", "opd:read"],
  ["/staff/departments/ipd", "ipd:read"],
  ["/staff/departments/pharmacy", "pharmacy:read"],
  ["/staff/departments/diagnostics", "diagnostics:read"],
  ["/staff/departments/emergency", "emergency:read"],
  ["/staff/departments/surgery", "surgery:read"],
  ["/staff/clinical-records", "clinical:read"],
  ["/staff/follow-up", "patients:engagement:read"],
  ["/staff/reports", "reports:read"],
  ["/staff/settings/abdm", "abdm:read"],
  ["/staff/settings/staff", "users:read"],
  ["/staff/abdm", "abdm:read"],
];
export const requiredPermission = path => staffPermissions.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`))?.[1];
export const landingPath = user => staffPermissions.find(([path, permission]) => path !== "/staff/patients/new" && user?.permissions?.includes(permission))?.[0] || "/staff";
