import { NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthSessionService } from '../auth/auth-session.service';
import { LoginRateLimitService } from '../auth/login-rate-limit.service';
import { JwtService } from '@nestjs/jwt';
import { RateLimitStoreService } from '../common/rate-limit/rate-limit-store.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { UsersService } from './users.service';

jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn().mockImplementation(() => ({
    signAsync: jest.fn().mockResolvedValue('mock-access-token'),
  })),
}));

/**
 * PostgreSQL integration for user persistence and UsersService hospital scoping.
 * List/update/status exercises the Prisma data layer; REST CRUD for users is not
 * implemented on UsersService (assign role/branch only).
 */
describe('Users database integration', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  const authSessionService = new AuthSessionService(prisma as never);
  const usersService = new UsersService(
    prisma as never,
    auditService,
    authSessionService,
  );
  const rateLimitStore = new RateLimitStoreService(prisma as never);
  const authService = new AuthService(
    prisma as never,
    new JwtService(),
    new LoginRateLimitService(rateLimitStore),
    auditService,
    authSessionService,
  );

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalAId: string;
  let hospitalBId: string;
  let branchAId: string;
  let roleAId: string;
  let roleBId: string;
  let adminActorId: string;
  let adminRoleId: string;

  const createdHospitalIds: string[] = [];
  const extraUserIds: string[] = [];

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      dbAvailable = false;
      return;
    }

    const hospitalA = await prisma.hospital.create({
      data: {
        name: `Users DB A ${runId}`,
        code: `UDB-A-${runId}`,
        branches: { create: { name: 'Main', code: 'MAIN' } },
        roles: {
          create: [
            { name: `STAFF-${runId}` },
            { name: `ADMIN-${runId}` },
          ],
        },
      },
      include: { branches: true, roles: true },
    });
    hospitalAId = hospitalA.id;
    branchAId = hospitalA.branches[0]!.id;
    roleAId = hospitalA.roles.find((r) => r.name.startsWith('STAFF'))!.id;
    adminRoleId = hospitalA.roles.find((r) => r.name.startsWith('ADMIN'))!.id;
    createdHospitalIds.push(hospitalAId);

    const hospitalB = await prisma.hospital.create({
      data: {
        name: `Users DB B ${runId}`,
        code: `UDB-B-${runId}`,
        roles: { create: { name: `B-ROLE-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalBId = hospitalB.id;
    roleBId = hospitalB.roles[0]!.id;
    createdHospitalIds.push(hospitalBId);

    const adminUser = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        roleId: adminRoleId,
        name: 'Admin',
        email: `admin-${runId}@test.com`,
        passwordHash: 'hash',
        status: UserStatus.ACTIVE,
      },
    });
    adminActorId = adminUser.id;
    extraUserIds.push(adminUser.id);
  });

  afterAll(async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }
    try {
      await prisma.auditLog.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      if (extraUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } });
      }
      await prisma.user.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      for (const hospitalId of createdHospitalIds) {
        await prisma.role.deleteMany({ where: { hospitalId } });
        await prisma.branch.deleteMany({ where: { hospitalId } });
        await prisma.hospital.delete({ where: { id: hospitalId } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  const itDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  };

  const adminActor = () => ({
    sub: adminActorId,
    hospitalId: hospitalAId,
    branchId: null as string | null,
    roleId: adminRoleId,
    role: 'ADMIN',
  });

  itDb('creates a user via AuthService.register and persists in PostgreSQL', async () => {
    const email = `registered-${runId}@test.com`;
    let userId: string | undefined;
    try {
      const created = await authService.register({
        hospitalId: hospitalAId,
        roleId: roleAId,
        name: 'Registered User',
        email,
        password: 'register-pass-12345',
      });
      userId = created.id;
      extraUserIds.push(userId);

      expect(created.hospitalId).toBe(hospitalAId);
      expect(created.status).toBe(UserStatus.ACTIVE);

      const row = await prisma.user.findUnique({ where: { id: userId } });
      expect(row).not.toBeNull();
      expect(row!.email).toBe(email);
      expect(row!.passwordHash).not.toBe('register-pass-12345');
      const matches = await bcrypt.compare(
        'register-pass-12345',
        row!.passwordHash,
      );
      expect(matches).toBe(true);
    } finally {
      if (userId) {
        await prisma.user.deleteMany({ where: { id: userId } });
        const idx = extraUserIds.indexOf(userId);
        if (idx >= 0) {
          extraUserIds.splice(idx, 1);
        }
      }
    }
  });

  itDb('rejects register when hospital or role references are invalid', async () => {
    await expect(
      authService.register({
        hospitalId: '00000000-0000-4000-8000-000000000099',
        roleId: roleAId,
        name: 'Bad Hospital',
        password: 'register-pass-12345',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    await expect(
      authService.register({
        hospitalId: hospitalAId,
        roleId: roleBId,
        name: 'Cross Hospital Role',
        password: 'register-pass-12345',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itDb('retrieves, updates, and changes user status in the database', async () => {
    const user = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        branchId: branchAId,
        roleId: roleAId,
        name: 'Lifecycle',
        email: `lifecycle-${runId}@test.com`,
        passwordHash: await bcrypt.hash('lifecycle-pass', 12),
        status: UserStatus.ACTIVE,
      },
    });
    try {
      const fetched = await prisma.user.findFirst({
        where: { id: user.id, hospitalId: hospitalAId },
      });
      expect(fetched?.name).toBe('Lifecycle');

      await prisma.user.update({
        where: { id: user.id },
        data: { name: 'Lifecycle Updated' },
      });
      const updated = await prisma.user.findUnique({ where: { id: user.id } });
      expect(updated?.name).toBe('Lifecycle Updated');

      await prisma.user.update({
        where: { id: user.id },
        data: { status: UserStatus.INACTIVE },
      });
      const inactive = await prisma.user.findUnique({ where: { id: user.id } });
      expect(inactive?.status).toBe(UserStatus.INACTIVE);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  itDb('lists users with pagination and hospital filter', async () => {
    const prefix = `page-${runId}`;
    const ids: string[] = [];
    try {
      for (let i = 0; i < 3; i++) {
        const row = await prisma.user.create({
          data: {
            hospitalId: hospitalAId,
            roleId: roleAId,
            name: `${prefix}-${i}`,
            email: `${prefix}-${i}@test.com`,
            passwordHash: 'hash',
          },
        });
        ids.push(row.id);
      }

      const page = await prisma.user.findMany({
        where: {
          hospitalId: hospitalAId,
          email: { startsWith: `${prefix}-` },
        },
        orderBy: { email: 'asc' },
        skip: 1,
        take: 1,
      });
      expect(page).toHaveLength(1);
      expect(page[0]!.email).toBe(`${prefix}-1@test.com`);

      const hospitalBUser = await prisma.user.create({
        data: {
          hospitalId: hospitalBId,
          roleId: roleBId,
          name: 'B User',
          email: `${prefix}-b@test.com`,
          passwordHash: 'hash',
        },
      });

      const onlyA = await prisma.user.findMany({
        where: { hospitalId: hospitalAId, email: { startsWith: prefix } },
      });
      expect(onlyA.every((u) => u.hospitalId === hospitalAId)).toBe(true);
      expect(onlyA.some((u) => u.id === hospitalBUser.id)).toBe(false);
    } finally {
      await prisma.user.deleteMany({
        where: { email: { startsWith: `${prefix}-` } },
      });
    }
  });

  itDb('cannot access users from another hospital via hospital-scoped service queries', async () => {
    const userB = await prisma.user.create({
      data: {
        hospitalId: hospitalBId,
        roleId: roleBId,
        name: 'Isolated B',
        email: `isolated-b-${runId}@test.com`,
        passwordHash: 'hash',
      },
    });
    try {
      await expect(
        usersService.assignRole(adminActor(), userB.id, { roleId: roleAId }),
      ).rejects.toBeInstanceOf(NotFoundException);

      const visible = await prisma.user.findFirst({
        where: { id: userB.id, hospitalId: hospitalAId },
      });
      expect(visible).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: userB.id } });
    }
  });

  itDb('rejects Prisma user create when roleId violates FK', async () => {
    await expect(
      prisma.user.create({
        data: {
          hospitalId: hospitalAId,
          roleId: '00000000-0000-4000-8000-000000000099',
          name: 'Bad FK',
          passwordHash: 'hash',
        },
      }),
    ).rejects.toMatchObject({
      code: 'P2003',
    } satisfies Partial<Prisma.PrismaClientKnownRequestError>);
  });
});