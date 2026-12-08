import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuditModule } from '../src/audit/audit.module';
import { AuthModule } from '../src/auth/auth.module';
import { CommonModule } from '../src/common/common.module';
import { UsersModule } from '../src/users/users.module';
import { authorizationHeader } from './support/staff-auth-http.util';
import {
  collectIsolatedDatabaseEvidence,
  IsolatedDatabaseEvidence,
} from './support/isolated-test-database.util';
import {
  ensureStaffAuthorizationHeader,
  StaffSessionIdMap,
} from './support/tenant-staff-auth-sessions.util';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
    AuditModule,
    AuthModule,
    UsersModule,
  ],
})
class UsersChangePasswordHttpE2eModule {}

describe('PATCH /users/me/password (HTTP e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let dbEvidence: IsolatedDatabaseEvidence | null = null;

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const initialPassword = 'http-init-pass-12345';
  const newPassword = 'http-new-pass-67890';
  const createdHospitalIds: string[] = [];
  const staffSessionIds: StaffSessionIdMap = new Map();

  let hospitalId: string;
  let roleId: string;
  let userId: string;

  const actor = () => ({
    sub: userId,
    hospitalId,
    branchId: null as string | null,
    roleId,
    role: `PWDHTTP-${runId}`,
  });

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      return;
    }

    try {
      dbEvidence = await collectIsolatedDatabaseEvidence(databaseUrl);
    } catch {
      dbEvidence = {
        isolated: false,
        configuredDatabaseName: null,
        activeDatabaseName: null,
        databaseUrl,
        reason: 'Could not connect to DATABASE_URL',
      };
      return;
    }
    if (!dbEvidence.isolated) {
      return;
    }

    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
    try {
      await prisma.$connect();
    } catch {
      dbEvidence = {
        ...dbEvidence,
        isolated: false,
        reason: 'Could not connect to isolated test database',
      };
      return;
    }

    const hospital = await prisma.hospital.create({
      data: {
        name: `HTTP pwd ${runId}`,
        code: `NPWD-${runId}`,
        roles: { create: { name: `PWDHTTP-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalId = hospital.id;
    roleId = hospital.roles[0]!.id;
    createdHospitalIds.push(hospitalId);

    const user = await prisma.user.create({
      data: {
        hospitalId,
        roleId,
        name: 'Pwd HTTP User',
        email: `pwd-http-${runId}@test.com`,
        passwordHash: await bcrypt.hash(initialPassword, 12),
        status: UserStatus.ACTIVE,
      },
    });
    userId = user.id;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [UsersChangePasswordHttpE2eModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (prisma) {
      await prisma.authSession.deleteMany({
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
    }
  });

  const itWithHttpDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbEvidence?.isolated) {
        return;
      }
      await fn();
    });
  };

  itWithHttpDb('rejects unauthenticated requests', async () => {
    await request(app.getHttpServer())
      .patch('/users/me/password')
      .send({
        currentPassword: initialPassword,
        newPassword,
      })
      .expect(401);
  });

  itWithHttpDb('changes password and invalidates the active session', async () => {
    const headers = await ensureStaffAuthorizationHeader(
      prisma,
      staffSessionIds,
      actor(),
    );
    const sid = staffSessionIds.get(userId)!;

    const changeRes = await request(app.getHttpServer())
      .patch('/users/me/password')
      .set(headers)
      .send({
        currentPassword: initialPassword,
        newPassword,
      })
      .expect(200);

    expect(changeRes.body).toEqual({ success: true });
    expect(JSON.stringify(changeRes.body)).not.toMatch(/passwordHash|refreshToken/i);

    await request(app.getHttpServer())
      .get('/users/me')
      .set(authorizationHeader({ ...actor(), sid }))
      .expect(401);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(await bcrypt.compare(newPassword, row.passwordHash)).toBe(true);
  });

  itWithHttpDb('rejects incorrect current password', async () => {
    const rowBefore = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const headers = await ensureStaffAuthorizationHeader(
      prisma,
      staffSessionIds,
      actor(),
    );

    await request(app.getHttpServer())
      .patch('/users/me/password')
      .set(headers)
      .send({
        currentPassword: 'not-the-current-password',
        newPassword: 'another-valid-pass-1',
      })
      .expect(401);

    const rowAfter = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(rowAfter.passwordHash).toBe(rowBefore.passwordHash);
  });

  itWithHttpDb('rejects caller-supplied user identifiers in body', async () => {
    const attemptedNewPassword = 'yet-another-pass-12345';
    const rowBefore = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const headers = await ensureStaffAuthorizationHeader(
      prisma,
      staffSessionIds,
      actor(),
    );

    await request(app.getHttpServer())
      .patch('/users/me/password')
      .set(headers)
      .send({
        currentPassword: newPassword,
        newPassword: attemptedNewPassword,
        userId: '00000000-0000-0000-0000-000000000099',
        hospitalId: '00000000-0000-0000-0000-000000000088',
      })
      .expect(400);

    const rowAfter = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(rowAfter.passwordHash).toBe(rowBefore.passwordHash);
    expect(await bcrypt.compare(newPassword, rowAfter.passwordHash)).toBe(true);
    expect(await bcrypt.compare(attemptedNewPassword, rowAfter.passwordHash)).toBe(
      false,
    );
  });
});