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
  ensureActiveStaffAuthSession,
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
class UsersMeHttpE2eModule {}

describe('GET /users/me (HTTP e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let dbEvidence: IsolatedDatabaseEvidence | null = null;

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const createdHospitalIds: string[] = [];

  let hospitalId: string;
  let roleId: string;
  let userId: string;
  let otherUserId: string;
  let staffSessionIds: StaffSessionIdMap = new Map();

  const actor = () => ({
    sub: userId,
    hospitalId,
    branchId: null as string | null,
    roleId,
    role: `ME-${runId}`,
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

    const perm = await prisma.permission.upsert({
      where: { name: 'opd:read' },
      update: {},
      create: { name: 'opd:read', description: 'read' },
    });

    const hospital = await prisma.hospital.create({
      data: {
        name: `HTTP me ${runId}`,
        code: `NME-${runId}`,
        roles: { create: { name: `ME-${runId}` } },
      },
      include: { roles: true },
    });
    hospitalId = hospital.id;
    roleId = hospital.roles[0]!.id;
    createdHospitalIds.push(hospitalId);

    await prisma.rolePermission.create({
      data: { roleId, permissionId: perm.id },
    });

    const passwordHash = await bcrypt.hash('me-http-pass-12345', 12);
    const user = await prisma.user.create({
      data: {
        hospitalId,
        roleId,
        name: 'Me HTTP User',
        email: `me-http-${runId}@test.com`,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    userId = user.id;

    const other = await prisma.user.create({
      data: {
        hospitalId,
        roleId,
        name: 'Other User',
        email: `me-other-${runId}@test.com`,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    otherUserId = other.id;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [UsersMeHttpE2eModule],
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

    await ensureActiveStaffAuthSession(prisma, staffSessionIds, {
      sub: userId,
      hospitalId,
      branchId: null,
      roleId,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (prisma) {
      await prisma.user.deleteMany({ where: { hospitalId: { in: createdHospitalIds } } });
      await prisma.rolePermission.deleteMany({
        where: { role: { hospitalId: { in: createdHospitalIds } } },
      });
      await prisma.authSession.deleteMany({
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

  itWithHttpDb('returns own profile for session-backed JWT', async () => {
    const headers = await ensureStaffAuthorizationHeader(
      prisma,
      staffSessionIds,
      actor(),
    );
    const res = await request(app.getHttpServer())
      .get('/users/me')
      .set(headers)
      .expect(200);

    expect(res.body.id).toBe(userId);
    expect(res.body.hospitalId).toBe(hospitalId);
    expect(res.body.email).toBe(`me-http-${runId}@test.com`);
    expect(res.body.permissions).toEqual(expect.arrayContaining(['opd:read']));
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(res.body)).not.toMatch(/refreshToken|passwordHash/i);
  });

  itWithHttpDb('rejects unauthenticated requests', async () => {
    await request(app.getHttpServer()).get('/users/me').expect(401);
  });

  itWithHttpDb('rejects JWT without session id', async () => {
    const token = authorizationHeader({
      ...actor(),
      sid: ' ',
    });
    await request(app.getHttpServer())
      .get('/users/me')
      .set(token)
      .expect(401);
  });

  itWithHttpDb('rejects revoked session', async () => {
    const revokedMap: StaffSessionIdMap = new Map();
    const sid = await ensureActiveStaffAuthSession(prisma, revokedMap, {
      sub: userId,
      hospitalId,
      branchId: null,
      roleId,
    });
    await prisma.authSession.update({
      where: { id: sid },
      data: { revokedAt: new Date() },
    });

    await request(app.getHttpServer())
      .get('/users/me')
      .set(authorizationHeader({ ...actor(), sid }))
      .expect(401);
  });

  itWithHttpDb('rejects inactive user session', async () => {
    const inactiveUser = await prisma.user.create({
      data: {
        hospitalId,
        roleId,
        name: 'Inactive',
        email: `inactive-${runId}@test.com`,
        passwordHash: await bcrypt.hash('inactive-pass-12345', 12),
        status: UserStatus.INACTIVE,
      },
    });
    try {
      const inactiveMap: StaffSessionIdMap = new Map();
      const sid = await ensureActiveStaffAuthSession(prisma, inactiveMap, {
        sub: inactiveUser.id,
        hospitalId,
        branchId: null,
        roleId,
      });
      await request(app.getHttpServer())
        .get('/users/me')
        .set(
          authorizationHeader({
            sub: inactiveUser.id,
            hospitalId,
            branchId: null,
            roleId,
            role: `ME-${runId}`,
            sid,
          }),
        )
        .expect(401);
    } finally {
      await prisma.authSession.deleteMany({
        where: { userId: inactiveUser.id },
      });
      await prisma.user.delete({ where: { id: inactiveUser.id } });
    }
  });

  itWithHttpDb('returns self even when another user id is passed as query', async () => {
    const headers = await ensureStaffAuthorizationHeader(
      prisma,
      staffSessionIds,
      actor(),
    );
    const res = await request(app.getHttpServer())
      .get('/users/me')
      .query({ userId: otherUserId, hospitalId: 'foreign-hospital' })
      .set(headers)
      .expect(200);

    expect(res.body.id).toBe(userId);
    expect(res.body.id).not.toBe(otherUserId);
  });

  itWithHttpDb('does not require users:read permission', async () => {
    const headers = await ensureStaffAuthorizationHeader(
      prisma,
      staffSessionIds,
      actor(),
    );
    await request(app.getHttpServer()).get('/users/me').set(headers).expect(200);
  });
});