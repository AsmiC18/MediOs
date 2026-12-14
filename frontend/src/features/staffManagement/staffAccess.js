export const canAssignRole = (role, user) => Array.isArray(role.permissionNames)
  && role.permissionNames.every(permission => user.permissions?.includes(permission));

export const availableBranches = (branches, user) => branches.filter(branch =>
  branch.isActive && (!user.branchId || branch.id === user.branchId));
