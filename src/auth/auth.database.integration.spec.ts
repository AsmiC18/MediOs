jest.mock('@nestjs/jwt', () => {
  const jwtLib = require('jsonwebtoken');
  return {
    JwtService: jest.fn().mockImplementation(() => ({
      signAsync: (payload: object) =>
        Promise.resolve(
          jwtLib.sign(
            payload,
            process.env.JWT_SECRET ||
              'test-jwt-secret-at-least-32-characters-long',
            { expiresIn: '15m' },
          ),
        ),
    })),
  };
});

import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { RateLimitStoreService } from '../common/rate-limit/rate-limit-store.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { AuthSessionService } from './auth-session.service';
import { AuthService } from './auth.service';
import { LoginRateLimitService } from './login-rate-limit.service';

/**
 * Supplements auth.service.j2.spec.ts with login-path cases not covered there
 * (inactive account, hospital scoping on login).
 */
describe('Auth database integration (login gaps)', () => {
  const prisma = new PrismaClient();
  const jwtService = new JwtService();
  const auditService = new AuditService(prisma as never);
  const authSessionService = new AuthSessionService(prisma as never);
  const rateLimitStore = new RateLimitStoreService(prisma as never);
  const loginRateLimitService = new LoginRateLimitService(rateLimitStore);

  const authService = new AuthService(
    prisma as never,
    jwtService,
    loginRateLimitService,
    auditService,
    authSessionService,
  );

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = 'password12345';

  let hospitalAId: string;
  let hospitalACode: string;
  let hospitalBId: string;
  let hospitalBCode: string;
  let roleAId: string;
  let sharedEmail: string;

  const createdUserIds: string[] = [];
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

    hospitalACode = `AUTH-A-${runId}`;
    const hospitalA = await prisma.hospital.create({
      data: {
        name: `Auth DB A ${runId}`,
        code: hospitalACode,
        roles: { create: { name: `ROLE-A-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalAId = hospitalA.id;
    roleAId = hospitalA.roles[0]!.id;
    createdHospitalIds.push(hospitalAId);

    hospitalBCode = `AUTH-B-${runId}`;
    const hospitalB = await prisma.hospital.create({
      data: { name: `Auth DB B ${runId}`, code: hospitalBCode },
    });
    hospitalBId = hospitalB.id;
    createdHospitalIds.push(hospitalBId);

    sharedEmail = `shared-${runId}@test.com`;
    const passwordHash = await bcrypt.hash(password, 12);

    const activeUser = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        roleId: roleAId,
        name: 'Active',
        email: `active-${runId}@test.com`,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    createdUserIds.push(activeUser.id);

    const inactiveUser = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        roleId: roleAId,
        name: 'Inactive',
        email: `inactive-${runId}@test.com`,
        passwordHash,
        status: UserStatus.INACTIVE,
      },
    });
    createdUserIds.push(inactiveUser.id);

    const scopedUser = await prisma.user.create({
      data: {
        hospitalId: hospitalAId,
        roleId: roleAId,
        name: 'Hospital A only',
        email: sharedEmail,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    createdUserIds.push(scopedUser.id);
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
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      for (const hospitalId of createdHospitalIds) {
        await prisma.role.deleteMany({ where: { hospitalId } });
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
      await rateLimitStore.deleteScope('login');
      await fn();
    });
  };

  itDb('rejects login for inactive user', async () => {
    await expect(
      authService.login({
        email: `inactive-${runId}@test.com`,
        password,
        hospitalCode: hospitalACode,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  itDb('rejects login when hospital code does not match user hospital', async () => {
    await expect(
      authService.login({
        email: sharedEmail,
        password,
        hospitalCode: hospitalBCode,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const stillInA = await prisma.user.findFirst({
      where: { email: sharedEmail, hospitalId: hospitalAId },
    });
    expect(stillInA).not.toBeNull();
    expect(stillInA!.hospitalId).toBe(hospitalAId);
    expect(stillInA!.hospitalId).not.toBe(hospitalBId);
  });

  itDb('rejects login for unknown hospital code without creating a session', async () => {
    await expect(
      authService.login({
        email: `active-${runId}@test.com`,
        password,
        hospitalCode: `NO-SUCH-${runId}`,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const sessions = await prisma.authSession.count({
      where: { hospitalId: hospitalAId },
    });
    expect(sessions).toBe(0);
  });
});