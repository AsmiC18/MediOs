import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { AuthSessionService } from '../auth/auth-session.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { UsersService } from './users.service';

describe('GET /users/me profile (integration)', () => {
  const prisma = new PrismaClient();
  const usersService = new UsersService(
    prisma as never,
    new AuditService(prisma as never),
    new AuthSessionService(prisma as never),
  );

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalAId: string;
  let hospitalBId: string;
  let roleAId: string;
  let roleBId: string;
  let userAId: string;
  let userBId: string;

  const createdHospitalIds: string[] = [];

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      dbAvailable = false;
      return;
    }

    const permPatientsRead = await prisma.permission.upsert({
      where: { name: 'patients:read' },
      update: {},
      create: { name: 'patients:read', description: 'read' },
    });
    const permOpdRead = await prisma.permission.upsert({
      where: { name: 'opd:read' },
      update: {},
      create: { name: 'opd:read', description: 'read' },
    });

    const hospitalA = await prisma.hospital.create({
      data: {
        name: `Me A ${runId}`,
        code: `ME-A-${runId}`,
        roles: { create: { name: `R-A-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalAId = hospitalA.id;
    roleAId = hospitalA.roles[0]!.id;
    createdHospitalIds.push(hospitalAId);

    await prisma.rolePermission.createMany({
      data: [
        { roleId: roleAId, permissionId: permPatientsRead.id },
        { roleId: roleAId, permissionId: permOpdRead.id },
      ],
      skipDuplicates: true,
    });

    const passwordHash = await bcrypt.hash('me-test-pass-12345', 12);
    const userA = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        roleId: roleAId,
        name: 'User A',
        email: `me-a-${runId}@test.com`,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    userAId = userA.id;

    const hospitalB = await prisma.hospital.create({
      data: {
        name: `Me B ${runId}`,
        code: `ME-B-${runId}`,
        roles: { create: { name: `R-B-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalBId = hospitalB.id;
    roleBId = hospitalB.roles[0]!.id;
    createdHospitalIds.push(hospitalBId);

    const userB = await prisma.user.create({
      data: {
        hospitalId: hospitalBId,
        roleId: roleBId,
        name: 'User B',
        email: `me-b-${runId}@test.com`,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    userBId = userB.id;
  });

  afterAll(async () => {
    if (!dbAvailable) {
      return;
    }
    await prisma.user.deleteMany({
      where: { hospitalId: { in: createdHospitalIds } },
    });
    await prisma.rolePermission.deleteMany({
      where: { role: { hospitalId: { in: createdHospitalIds } } },
    });
    await prisma.role.deleteMany({
      where: { hospitalId: { in: createdHospitalIds } },
    });
    await prisma.hospital.deleteMany({
      where: { id: { in: createdHospitalIds } },
    });
    await prisma.$disconnect();
  });

  const itWithDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  };

  itWithDb('returns authenticated user profile with role permissions', async () => {
    const profile = await usersService.getAuthenticatedProfile({
      sub: userAId,
      hospitalId: hospitalAId,
      branchId: null,
      roleId: roleAId,
      role: `R-A-${runId}`,
    });

    expect(profile.id).toBe(userAId);
    expect(profile.hospitalId).toBe(hospitalAId);
    expect(profile.email).toBe(`me-a-${runId}@test.com`);
    expect(profile.permissions).toEqual(
      expect.arrayContaining(['patients:read', 'opd:read']),
    );
    expect(profile).not.toHaveProperty('passwordHash');
    const serialized = JSON.stringify(profile);
    expect(serialized).not.toMatch(/passwordHash|refreshToken/i);
  });

  itWithDb('cannot load another hospital user via actor context', async () => {
    await expect(
      usersService.getAuthenticatedProfile({
        sub: userBId,
        hospitalId: hospitalAId,
        branchId: null,
        roleId: roleAId,
        role: `R-A-${runId}`,
      }),
    ).rejects.toThrow('User not found');
  });

  itWithDb('ignores impersonation: hospital B actor always gets user B only', async () => {
    const profile = await usersService.getAuthenticatedProfile({
      sub: userBId,
      hospitalId: hospitalBId,
      branchId: null,
      roleId: roleBId,
      role: `R-B-${runId}`,
    });
    expect(profile.id).toBe(userBId);
    expect(profile.hospitalId).toBe(hospitalBId);
  });
});