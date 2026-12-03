import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { resolveRefreshExpiresAt } from '../../src/auth/auth-token.config';
import {
  generateRefreshToken,
  hashRefreshToken,
} from '../../src/auth/refresh-token.util';
import {
  TenantActor,
  TenantIsolationWorld,
} from '../../src/test-support/tenant-isolation/tenant-isolation-world';
import {
  authorizationHeader,
  StaffHttpAuthUser,
} from './staff-auth-http.util';

export type StaffSessionIdMap = Map<string, string>;

function collectWorldActors(world: TenantIsolationWorld): TenantActor[] {
  return [
    world.adminA,
    world.staffA1,
    world.staffA2,
    world.adminB,
    world.staffNoPermsA,
    world.staffPatientsReadOnlyA,
    world.staffReportsReadOnlyA,
    world.staffRolesReadOnlyA,
    world.staffHospitalsReadOnlyA,
    world.staffPlansReadOnlyA,
    world.staffUsersManageA,
    world.staffAuditExportA1,
  ];
}

export async function seedStaffAuthSessionsForTenantWorld(
  prisma: PrismaClient,
  world: TenantIsolationWorld,
): Promise<StaffSessionIdMap> {
  const map: StaffSessionIdMap = new Map();
  const expiresAt = resolveRefreshExpiresAt();

  for (const actor of collectWorldActors(world)) {
    const refreshToken = generateRefreshToken();
    const session = await prisma.authSession.create({
      data: {
        userId: actor.sub,
        hospitalId: actor.hospitalId,
        branchId: actor.branchId,
        refreshTokenHash: hashRefreshToken(refreshToken),
        expiresAt,
        familyId: randomUUID(),
      },
    });
    map.set(actor.sub, session.id);
  }

  return map;
}

async function createStaffAuthSession(
  prisma: PrismaClient,
  actor: TenantActor,
): Promise<string> {
  const refreshToken = generateRefreshToken();
  const session = await prisma.authSession.create({
    data: {
      userId: actor.sub,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: resolveRefreshExpiresAt(),
      familyId: randomUUID(),
    },
  });
  return session.id;
}

export async function ensureActiveStaffAuthSession(
  prisma: PrismaClient,
  map: StaffSessionIdMap,
  actor: TenantActor,
): Promise<string> {
  const cached = map.get(actor.sub);
  if (cached) {
    const row = await prisma.authSession.findFirst({
      where: {
        id: cached,
        userId: actor.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (row) {
      return cached;
    }
  }

  const sid = await createStaffAuthSession(prisma, actor);
  map.set(actor.sub, sid);
  return sid;
}

export async function ensureStaffAuthorizationHeader(
  prisma: PrismaClient,
  map: StaffSessionIdMap,
  user: Omit<StaffHttpAuthUser, 'sid'>,
): Promise<{ Authorization: string }> {
  const actor: TenantActor = {
    sub: user.sub,
    hospitalId: user.hospitalId,
    branchId: user.branchId ?? null,
    roleId: user.roleId,
  };
  const sid = await ensureActiveStaffAuthSession(prisma, map, actor);
  return authorizationHeader({ ...user, sid });
}