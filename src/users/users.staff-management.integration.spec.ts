import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthSessionService } from '../auth/auth-session.service';
import { LoginRateLimitService } from '../auth/login-rate-limit.service';
import { JwtService } from '@nestjs/jwt';
import { RateLimitStoreService } from '../common/rate-limit/rate-limit-store.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import {
  USER_CREATED,
  USER_STATUS_CHANGED,
  USER_UPDATED,
} from './user-audit.actions';
import { UsersService } from './users.service';

jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn().mockImplementation(() => ({
    signAsync: jest.fn().mockResolvedValue('mock-access-token'),
  })),
}));

describe('Users staff management (integration)', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  const rateLimitStore = new RateLimitStoreService(prisma as never);
  const authSessionService = new AuthSessionService(prisma as never);
  const usersService = new UsersService(
    prisma as never,
    auditService,
    authSessionService,
  );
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
  let branchBId: string;
  let roleStaffId: string;
  let roleAdminId: string;
  let roleBId: string;
  let managePermissionId: string;

  let adminUserId: string;
  let branchStaffId: string;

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

    const perm = await prisma.permission.upsert({
      where: { name: 'roles:manage' },
      update: {},
      create: {
        name: 'roles:manage',
        description: 'Manage roles',
      },
    });
    managePermissionId = perm.id;

    const hospitalA = await prisma.hospital.create({
      data: {
        name: `Staff API A ${runId}`,
        code: `STA-A-${runId}`,
        branches: {
          create: [
            { name: 'Main', code: 'MAIN' },
            { name: 'Annex', code: 'ANNEX' },
          ],
        },
        roles: {
          create: [
            { name: `ADMIN-${runId}` },
            { name: `STAFF-${runId}` },
          ],
        },
      },
      include: { branches: true, roles: true },
    });
    hospitalAId = hospitalA.id;
    branchAId = hospitalA.branches.find((b) => b.code === 'MAIN')!.id;
    branchBId = hospitalA.branches.find((b) => b.code === 'ANNEX')!.id;
    roleAdminId = hospitalA.roles.find((r) => r.name.startsWith('ADMIN'))!.id;
    roleStaffId = hospitalA.roles.find((r) => r.name.startsWith('STAFF'))!.id;
    createdHospitalIds.push(hospitalAId);

    await prisma.rolePermission.create({
      data: { roleId: roleAdminId, permissionId: managePermissionId },
    });

    adminUserId = (
      await prisma.user.create({
        data: {
          hospitalId: hospitalAId,
          roleId: roleAdminId,
          name: 'Hospital Admin',
          email: `admin-staff-${runId}@test.com`,
          passwordHash: 'hash',
          status: UserStatus.ACTIVE,
        },
      })
    ).id;

    branchStaffId = (
      await prisma.user.create({
        data: {
          hospitalId: hospitalAId,
          branchId: branchAId,
          roleId: roleStaffId,
          name: 'Branch Staff',
          email: `branch-staff-${runId}@test.com`,
          passwordHash: 'hash',
          status: UserStatus.ACTIVE,
        },
      })
    ).id;

    const hospitalB = await prisma.hospital.create({
      data: {
        name: `Staff API B ${runId}`,
        code: `STA-B-${runId}`,
        roles: { create: { name: `B-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalBId = hospitalB.id;
    roleBId = hospitalB.roles[0]!.id;
    createdHospitalIds.push(hospitalBId);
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
      await prisma.authSession.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.user.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      for (const hospitalId of createdHospitalIds) {
        await prisma.rolePermission.deleteMany({
          where: { role: { hospitalId } },
        });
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

  const hospitalAdmin = () => ({
    sub: adminUserId,
    hospitalId: hospitalAId,
    branchId: null as string | null,
    roleId: roleAdminId,
    role: 'ADMIN',
  });

  const branchActor = () => ({
    sub: branchStaffId,
    hospitalId: hospitalAId,
    branchId: branchAId,
    roleId: roleStaffId,
    role: 'STAFF',
  });

  itDb('lists users with pagination and search', async () => {
    const prefix = `list-${runId}`;
    const ids: string[] = [];
    try {
      for (const email of [`${prefix}-a@test.com`, `${prefix}-b@test.com`]) {
        ids.push(
          (
            await usersService.create(hospitalAdmin(), {
              roleId: roleStaffId,
              name: `Search ${email}`,
              email,
              password: 'list-pass-12345',
            })
          ).id,
        );
      }

      const page1 = await usersService.findAll(hospitalAdmin(), {
        search: prefix,
        page: 1,
        limit: 1,
      });
      expect(page1.data).toHaveLength(1);
      expect(page1.meta.total).toBe(2);
      expect(page1.meta.totalPages).toBe(2);
      expect(page1.data[0]!.email).toBeDefined();
      expect(
        (page1.data[0] as { passwordHash?: string }).passwordHash,
      ).toBeUndefined();
    } finally {
      if (ids.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
    }
  });

  itDb('filters by branch and status', async () => {
    const inactiveId = (
      await usersService.create(hospitalAdmin(), {
        roleId: roleStaffId,
        name: 'Inactive Filter',
        email: `inactive-filter-${runId}@test.com`,
        password: 'list-pass-12345',
        branchId: branchBId,
      })
    ).id;
    try {
      await usersService.updateStatus(hospitalAdmin(), inactiveId, {
        status: UserStatus.INACTIVE,
      });

      const inactiveOnly = await usersService.findAll(hospitalAdmin(), {
        status: UserStatus.INACTIVE,
        search: `inactive-filter-${runId}`,
      });
      expect(inactiveOnly.data.some((u) => u.id === inactiveId)).toBe(true);

      const branchOnly = await usersService.findAll(hospitalAdmin(), {
        branchId: branchBId,
        search: `inactive-filter-${runId}`,
      });
      expect(branchOnly.data.every((u) => u.branchId === branchBId)).toBe(true);
    } finally {
      await prisma.user.delete({ where: { id: inactiveId } });
    }
  });

  itDb('retrieves profile with hospital isolation', async () => {
    const profile = await usersService.findOne(hospitalAdmin(), branchStaffId);
    expect(profile.email).toBe(`branch-staff-${runId}@test.com`);
    expect(profile.role.name).toContain('STAFF');

    const userB = await prisma.user.create({
      data: {
        hospitalId: hospitalBId,
        roleId: roleBId,
        name: 'B only',
        email: `b-only-${runId}@test.com`,
        passwordHash: 'hash',
      },
    });
    try {
      await expect(
        usersService.findOne(hospitalAdmin(), userB.id),
      ).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      await prisma.user.delete({ where: { id: userB.id } });
    }
  });

  itDb('branch-scoped actor cannot read users in another branch', async () => {
    const annexUserId = (
      await usersService.create(hospitalAdmin(), {
        roleId: roleStaffId,
        name: 'Annex User',
        email: `annex-${runId}@test.com`,
        password: 'list-pass-12345',
        branchId: branchBId,
      })
    ).id;
    try {
      await expect(
        usersService.findOne(branchActor(), annexUserId),
      ).rejects.toBeInstanceOf(ForbiddenException);
    } finally {
      await prisma.user.delete({ where: { id: annexUserId } });
    }
  });

  itDb('creates staff with hashed password and invalid role rejected', async () => {
    let createdId: string | undefined;
    try {
      const created = await usersService.create(hospitalAdmin(), {
        roleId: roleStaffId,
        name: 'Provisioned',
        email: `provisioned-${runId}@test.com`,
        password: 'provision-pass',
        branchId: branchAId,
      });
      createdId = created.id;

      const row = await prisma.user.findUnique({ where: { id: createdId } });
      expect(row!.hospitalId).toBe(hospitalAId);
      expect(await bcrypt.compare('provision-pass', row!.passwordHash)).toBe(
        true,
      );

      const audit = await prisma.auditLog.findFirst({
        where: {
          hospitalId: hospitalAId,
          action: USER_CREATED,
          entityId: createdId,
        },
      });
      expect(audit).not.toBeNull();

      await expect(
        usersService.create(hospitalAdmin(), {
          roleId: roleBId,
          name: 'Bad role',
          password: 'provision-pass',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      if (createdId) {
        await prisma.user.delete({ where: { id: createdId } });
      }
    }
  });

  itDb('rejects duplicate email on create and update', async () => {
    const firstId = (
      await usersService.create(hospitalAdmin(), {
        roleId: roleStaffId,
        name: 'First',
        email: `dup-a-${runId}@test.com`,
        password: 'provision-pass',
      })
    ).id;
    const secondId = (
      await usersService.create(hospitalAdmin(), {
        roleId: roleStaffId,
        name: 'Second',
        email: `dup-b-${runId}@test.com`,
        password: 'provision-pass',
      })
    ).id;
    try {
      await expect(
        usersService.create(hospitalAdmin(), {
          roleId: roleStaffId,
          name: 'Dup',
          email: `dup-a-${runId}@test.com`,
          password: 'provision-pass',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      await expect(
        usersService.update(hospitalAdmin(), secondId, {
          email: `dup-a-${runId}@test.com`,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    } finally {
      await prisma.user.deleteMany({ where: { id: { in: [firstId, secondId] } } });
    }
  });

  itDb('updates profile fields and audits', async () => {
    const userId = (
      await usersService.create(hospitalAdmin(), {
        roleId: roleStaffId,
        name: 'Before',
        email: `update-${runId}@test.com`,
        password: 'provision-pass',
      })
    ).id;
    try {
      const updated = await usersService.update(hospitalAdmin(), userId, {
        name: 'After',
        phone: '9999999999',
      });
      expect(updated.name).toBe('After');
      expect(updated.phone).toBe('9999999999');

      const audit = await prisma.auditLog.findFirst({
        where: {
          hospitalId: hospitalAId,
          action: USER_UPDATED,
          entityId: userId,
        },
      });
      expect(audit).not.toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: userId } });
    }
  });

  itDb('assignRole revokes active auth sessions for target user', async () => {
    const passwordHash = await bcrypt.hash('role-sess-pass123', 12);
    const email = `role-sess-${runId}@test.com`;
    const targetId = (
      await prisma.user.create({
        data: {
          hospitalId: hospitalAId,
          branchId: branchAId,
          roleId: roleStaffId,
          name: 'Role Sess',
          email,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      })
    ).id;

    const login = await authService.login({
      email,
      password: 'role-sess-pass123',
      hospitalCode: `STA-A-${runId}`,
    });

    try {
      await usersService.assignRole(hospitalAdmin(), targetId, {
        roleId: roleAdminId,
      });

      const active = await prisma.authSession.count({
        where: { userId: targetId, revokedAt: null },
      });
      expect(active).toBe(0);

      await expect(authService.refresh(login.refreshToken)).rejects.toBeDefined();
    } finally {
      await prisma.authSession.deleteMany({ where: { userId: targetId } });
      await prisma.user.delete({ where: { id: targetId } });
    }
  });

  itDb('assignBranch revokes active auth sessions for target user', async () => {
    const passwordHash = await bcrypt.hash('branch-sess-pass12', 12);
    const email = `branch-sess-${runId}@test.com`;
    const targetId = (
      await prisma.user.create({
        data: {
          hospitalId: hospitalAId,
          branchId: branchAId,
          roleId: roleStaffId,
          name: 'Branch Sess',
          email,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      })
    ).id;

    const login = await authService.login({
      email,
      password: 'branch-sess-pass12',
      hospitalCode: `STA-A-${runId}`,
    });

    try {
      await usersService.assignBranch(hospitalAdmin(), targetId, {
        branchId: branchBId,
      });

      const active = await prisma.authSession.count({
        where: { userId: targetId, revokedAt: null },
      });
      expect(active).toBe(0);

      await expect(authService.refresh(login.refreshToken)).rejects.toBeDefined();
    } finally {
      await prisma.authSession.deleteMany({ where: { userId: targetId } });
      await prisma.user.delete({ where: { id: targetId } });
    }
  });

  itDb('deactivates user, revokes sessions, and blocks last RBAC admin', async () => {
    const passwordHash = await bcrypt.hash('deact-pass-12345', 12);
    const targetId = (
      await prisma.user.create({
        data: {
          hospitalId: hospitalAId,
          roleId: roleStaffId,
          name: 'To Deactivate',
          email: `deact-${runId}@test.com`,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      })
    ).id;

    const login = await authService.login({
      email: `deact-${runId}@test.com`,
      password: 'deact-pass-12345',
      hospitalCode: `STA-A-${runId}`,
    });

    const activeSessionsBefore = await prisma.authSession.count({
      where: { userId: targetId, revokedAt: null },
    });
    expect(activeSessionsBefore).toBeGreaterThan(0);

    try {
      await usersService.updateStatus(hospitalAdmin(), targetId, {
        status: UserStatus.INACTIVE,
      });

      const revoked = await prisma.authSession.count({
        where: { userId: targetId, revokedAt: { not: null } },
      });
      expect(revoked).toBeGreaterThan(0);

      await expect(
        authService.refresh(login.refreshToken),
      ).rejects.toBeDefined();

      const soloHospital = await prisma.hospital.create({
        data: {
          name: `Solo RBAC ${runId}`,
          code: `SOLO-${runId}`,
          roles: { create: { name: `SOLO-ADMIN-${runId}` } },
        },
        include: { roles: true },
      });
      const soloRoleId = soloHospital.roles[0]!.id;
      await prisma.rolePermission.create({
        data: { roleId: soloRoleId, permissionId: managePermissionId },
      });
      const soloAdminId = (
        await prisma.user.create({
          data: {
            hospitalId: soloHospital.id,
            roleId: soloRoleId,
            name: 'Solo',
            email: `solo-${runId}@test.com`,
            passwordHash: 'hash',
            status: UserStatus.ACTIVE,
          },
        })
      ).id;
      const soloActor = {
        sub: soloAdminId,
        hospitalId: soloHospital.id,
        branchId: null as string | null,
        roleId: soloRoleId,
        role: 'ADMIN',
      };

      await expect(
        usersService.updateStatus(soloActor, soloAdminId, {
          status: UserStatus.INACTIVE,
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      await prisma.user.delete({ where: { id: soloAdminId } });
      await prisma.rolePermission.deleteMany({ where: { roleId: soloRoleId } });
      await prisma.role.deleteMany({ where: { hospitalId: soloHospital.id } });
      await prisma.hospital.delete({ where: { id: soloHospital.id } });
    } finally {
      await prisma.authSession.deleteMany({ where: { userId: targetId } });
      await prisma.user.delete({ where: { id: targetId } });
    }
  });
});