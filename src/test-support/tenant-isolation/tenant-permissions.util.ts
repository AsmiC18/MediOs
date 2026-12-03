import { Prisma, PrismaClient } from '@prisma/client';

const TENANT_TEST_PERMISSIONS = [
  'patients:read',
  'patients:update',
  'patients:create',
  'billing:read',
  'billing:manage',
  'payments:read',
  'payments:manage',
  'clinical:read',
  'clinical:manage',
  'scheduling:read',
  'scheduling:manage',
  'diagnostics:read',
  'diagnostics:manage',
  'notifications:read',
  'notifications:manage',
  'notifications:delivery:manage',
  'users:read',
  'users:manage',
  'audit:read',
  'audit:export',
  'reports:read',
  'reports:export',
  'staff-notifications:read',
  'staff-notifications:manage',
  'opd:read',
  'opd:manage',
  'ipd:read',
  'ipd:manage',
  'surgery:read',
  'surgery:manage',
  'roles:read',
  'roles:manage',
  'hospitals:read',
  'hospitals:manage',
  'hospitals:razorpay:manage',
  'branches:read',
  'branches:manage',
  'plans:read',
  'plans:manage',
  'insurance:reports:read',
  'insurance:reports:export',
] as const;

let sharedPermissionIds: Promise<Map<string, string>> | null = null;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

async function findOrCreatePermission(
  prisma: PrismaClient,
  name: string,
): Promise<string> {
  const existing = await prisma.permission.findUnique({
    where: { name },
    select: { id: true },
  });
  if (existing) {
    return existing.id;
  }

  try {
    const created = await prisma.permission.create({
      data: { name, description: `Tenant isolation test: ${name}` },
      select: { id: true },
    });
    return created.id;
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await prisma.permission.findUnique({
        where: { name },
        select: { id: true },
      });
      if (raced) {
        return raced.id;
      }
    }
    throw error;
  }
}

async function loadSharedPermissionIds(
  prisma: PrismaClient,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const name of TENANT_TEST_PERMISSIONS) {
    map.set(name, await findOrCreatePermission(prisma, name));
  }
  return map;
}

function sharedPermissions(prisma: PrismaClient): Promise<Map<string, string>> {
  if (!sharedPermissionIds) {
    sharedPermissionIds = loadSharedPermissionIds(prisma);
  }
  return sharedPermissionIds;
}

export async function ensurePermissionsForRole(
  prisma: PrismaClient,
  roleId: string,
): Promise<void> {
  await ensurePermissionsSubset(prisma, roleId, TENANT_TEST_PERMISSIONS);
}

export async function ensurePermissionsSubset(
  prisma: PrismaClient,
  roleId: string,
  permissionNames: readonly string[],
): Promise<void> {
  const permissionIds = await sharedPermissions(prisma);
  for (const name of permissionNames) {
    const permissionId = permissionIds.get(name);
    if (!permissionId) {
      throw new Error(`Unknown tenant test permission: ${name}`);
    }
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId,
          permissionId,
        },
      },
      update: {},
      create: {
        roleId,
        permissionId,
      },
    });
  }
}