import { UnauthorizedException } from '@nestjs/common';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthSessionService } from '../auth/auth-session.service';
import { LoginRateLimitService } from '../auth/login-rate-limit.service';
import { JwtService } from '@nestjs/jwt';
import { RateLimitStoreService } from '../common/rate-limit/rate-limit-store.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { USER_PASSWORD_CHANGED } from './user-audit.actions';
import { UsersService } from './users.service';

jest.mock('@nestjs/jwt', () => ({
  JwtService: jest.fn().mockImplementation(() => ({
    signAsync: jest.fn().mockResolvedValue('mock-access-token'),
  })),
}));

describe('PATCH /users/me/password (integration)', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  const authSessionService = new AuthSessionService(prisma as never);
  const usersService = new UsersService(
    prisma as never,
    auditService,
    authSessionService,
  );
  const authService = new AuthService(
    prisma as never,
    new JwtService(),
    new LoginRateLimitService(new RateLimitStoreService(prisma as never)),
    auditService,
    authSessionService,
  );

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const initialPassword = 'initial-pass-12345';
  const newPassword = 'rotated-pass-67890';

  let hospitalId: string;
  let roleId: string;
  let userId: string;
  let hospitalCode: string;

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

    hospitalCode = `PWD-${runId}`;
    const hospital = await prisma.hospital.create({
      data: {
        name: `Pwd ${runId}`,
        code: hospitalCode,
        roles: { create: { name: `R-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalId = hospital.id;
    roleId = hospital.roles[0]!.id;
    createdHospitalIds.push(hospitalId);

    const passwordHash = await bcrypt.hash(initialPassword, 12);
    const user = await prisma.user.create({
      data: {
        hospitalId,
        roleId,
        name: 'Pwd User',
        email: `pwd-${runId}@test.com`,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (!dbAvailable) {
      return;
    }
    await prisma.authSession.deleteMany({
      where: { hospitalId: { in: createdHospitalIds } },
    });
    await prisma.auditLog.deleteMany({
      where: { hospitalId: { in: createdHospitalIds } },
    });
    await prisma.user.deleteMany({
      where: { hospitalId: { in: createdHospitalIds } },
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

  const actor = () => ({
    sub: userId,
    hospitalId,
    branchId: null as string | null,
    roleId,
    role: `R-${runId}`,
  });

  itWithDb('changes password, revokes sessions, and rotates login credentials', async () => {
    const loginBefore = await authService.login({
      email: `pwd-${runId}@test.com`,
      password: initialPassword,
      hospitalCode,
    });
    expect(loginBefore.accessToken).toBeTruthy();

    const otherSession = await authSessionService.createSessionForUser({
      id: userId,
      hospitalId,
      branchId: null,
      roleId,
      email: `pwd-${runId}@test.com`,
      name: 'Pwd User',
      phone: null,
      passwordHash: 'ignored',
      status: UserStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
      role: { name: `R-${runId}` },
    });

    const activeBefore = await prisma.authSession.count({
      where: { userId, revokedAt: null },
    });
    expect(activeBefore).toBeGreaterThanOrEqual(2);

    const result = await usersService.changeAuthenticatedPassword(actor(), {
      currentPassword: initialPassword,
      newPassword,
    });
    expect(result).toEqual({ success: true });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(row.passwordHash).not.toBe(initialPassword);
    expect(await bcrypt.compare(newPassword, row.passwordHash)).toBe(true);
    expect(await bcrypt.compare(initialPassword, row.passwordHash)).toBe(false);

    const activeAfter = await prisma.authSession.count({
      where: { userId, revokedAt: null },
    });
    expect(activeAfter).toBe(0);

    const revokedSessions = await prisma.authSession.findMany({
      where: { userId, revokeReason: 'password_changed' },
    });
    expect(revokedSessions.length).toBeGreaterThanOrEqual(2);
    expect(
      revokedSessions.some((session) => session.id === otherSession.sessionId),
    ).toBe(true);

    await expect(
      authService.login({
        email: `pwd-${runId}@test.com`,
        password: initialPassword,
        hospitalCode,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const loginAfter = await authService.login({
      email: `pwd-${runId}@test.com`,
      password: newPassword,
      hospitalCode,
    });
    expect(loginAfter.accessToken).toBeTruthy();

    const audit = await prisma.auditLog.findFirst({
      where: {
        hospitalId,
        userId,
        action: USER_PASSWORD_CHANGED,
        entityId: userId,
      },
    });
    expect(audit).not.toBeNull();
    expect(JSON.stringify(audit!.metadata ?? {})).not.toMatch(/password/i);
  });

  itWithDb('leaves password and sessions unchanged on bad current password', async () => {
    await authService.login({
      email: `pwd-${runId}@test.com`,
      password: newPassword,
      hospitalCode,
    });

    const rowBefore = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const activeBefore = await prisma.authSession.count({
      where: { userId, revokedAt: null },
    });

    await expect(
      usersService.changeAuthenticatedPassword(actor(), {
        currentPassword: 'definitely-wrong-password',
        newPassword: 'another-new-pass-99',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const rowAfter = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(rowAfter.passwordHash).toBe(rowBefore.passwordHash);
    const activeAfter = await prisma.authSession.count({
      where: { userId, revokedAt: null },
    });
    expect(activeAfter).toBe(activeBefore);
  });
});