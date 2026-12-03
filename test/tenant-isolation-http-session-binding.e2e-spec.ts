import { INestApplication } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { resolveJwtSecret } from '../src/common/config/jwt.config';
import { hashStaffPassword } from '../src/auth/staff-password.util';
import { StaffJwtPayload } from '../src/auth/staff-jwt-payload.util';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';
import { TenantIsolationWorld } from '../src/test-support/tenant-isolation/tenant-isolation-world';
import { ensureStaffAuthorizationHeader } from './support/tenant-staff-auth-sessions.util';
import { createTenantIsolationHttpContext } from './support/tenant-isolation-http.harness';

type AuthLoginResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

const TEST_PASSWORD = 'Phase8SessionPass1!';

describe('Access token session binding (HTTP e2e)', () => {
  const ctx = createTenantIsolationHttpContext();
  let app: INestApplication<App>;
  let world: TenantIsolationWorld;
  let hospitalCode: string;

  const authHeader = (actor: {
    sub: string;
    hospitalId: string;
    branchId: string | null;
    roleId: string;
  }) =>
    ensureStaffAuthorizationHeader(ctx.prisma!, ctx.staffSessionIds!, {
      sub: actor.sub,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId,
      roleId: actor.roleId,
      role: 'TENANT_TEST',
    });

  const decodeStaffJwt = (accessToken: string): StaffJwtPayload =>
    jwt.decode(accessToken) as StaffJwtPayload;

  const loginAsEmail = async (email: string): Promise<AuthLoginResponse> => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email,
        password: TEST_PASSWORD,
        hospitalCode,
      })
      .expect(201);
    return res.body as AuthLoginResponse;
  };

  const setKnownPassword = async (userId: string) => {
    const passwordHash = await hashStaffPassword(TEST_PASSWORD);
    await ctx.prisma!.user.update({
      where: { id: userId },
      data: { passwordHash, status: UserStatus.ACTIVE },
    });
  };

  beforeAll(async () => {
    await ctx.connect();
    if (!ctx.dbReady || !ctx.app || !ctx.world) {
      if (isTestDatabaseRequired()) {
        throw new Error(
          'Isolated medios_test database is required for session binding HTTP e2e.',
        );
      }
      return;
    }
    app = ctx.app;
    world = ctx.world;
    hospitalCode = `TIA-${world.runId}`;

    await setKnownPassword(world.staffA1.sub);
    await setKnownPassword(world.adminA.sub);
    await setKnownPassword(world.staffPatientsReadOnlyA.sub);
  });

  afterAll(() => ctx.close());

  const itHttp = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!ctx.dbReady) {
        if (isTestDatabaseRequired()) {
          throw new Error('Database not ready');
        }
        return;
      }
      await fn();
    });
  };

  itHttp('login issues access token bound to an active AuthSession row', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const session = await loginAsEmail(email);
    const claims = decodeStaffJwt(session.accessToken);
    expect(claims.sid).toBeTruthy();

    const row = await ctx.prisma!.authSession.findUnique({
      where: { id: claims.sid },
    });
    expect(row?.userId).toBe(world.staffA1.sub);
    expect(row?.revokedAt).toBeNull();

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(200);
  });

  itHttp('logout immediately invalidates the bound access token', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const session = await loginAsEmail(email);
    const sid = decodeStaffJwt(session.accessToken).sid;

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ refreshToken: session.refreshToken })
      .expect(201);

    const row = await ctx.prisma!.authSession.findUnique({ where: { id: sid } });
    expect(row?.revokedAt).not.toBeNull();

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(401);
  });

  itHttp('two logins create independent sessions; logout of one device leaves the other valid', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const deviceA = await loginAsEmail(email);
    const deviceB = await loginAsEmail(email);

    expect(decodeStaffJwt(deviceA.accessToken).sid).not.toBe(
      decodeStaffJwt(deviceB.accessToken).sid,
    );

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${deviceA.accessToken}`)
      .send({ refreshToken: deviceA.refreshToken })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${deviceA.accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${deviceB.accessToken}`)
      .expect(200);
  });

  itHttp('revoking all user sessions invalidates every bound access token', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const deviceA = await loginAsEmail(email);
    const deviceB = await loginAsEmail(email);

    await ctx.prisma!.authSession.updateMany({
      where: { userId: world.staffA1.sub, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokeReason: 'admin_probe',
      },
    });

    const active = await ctx.prisma!.authSession.count({
      where: { userId: world.staffA1.sub, revokedAt: null },
    });
    expect(active).toBe(0);

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${deviceA.accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${deviceB.accessToken}`)
      .expect(401);
  });

  itHttp('deactivation invalidates bound access tokens', async () => {
    const email = `pat-read-a1-subset-${world.runId}@tenant-test.invalid`;
    await setKnownPassword(world.staffPatientsReadOnlyA.sub);
    const session = await loginAsEmail(email);

    await request(app.getHttpServer())
      .patch(`/users/${world.staffPatientsReadOnlyA.sub}/status`)
      .set(await authHeader(world.adminA))
      .send({ status: UserStatus.INACTIVE })
      .expect(200);

    try {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(401);
    } finally {
      await ctx.prisma!.user.update({
        where: { id: world.staffPatientsReadOnlyA.sub },
        data: { status: UserStatus.ACTIVE },
      });
    }
  });

  itHttp('role change via admin API revokes sessions and invalidates access tokens', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const session = await loginAsEmail(email);
    const previousRoleId = world.staffA1.roleId;

    try {
      await request(app.getHttpServer())
        .patch(`/users/${world.staffA1.sub}/role`)
        .set(await authHeader(world.adminA))
        .send({ roleId: world.disposableRoleAId })
        .expect(200);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(401);
    } finally {
      await ctx.prisma!.user.update({
        where: { id: world.staffA1.sub },
        data: { roleId: previousRoleId },
      });
    }
  });

  itHttp('branch change via admin API revokes sessions and invalidates access tokens', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const session = await loginAsEmail(email);

    try {
      await request(app.getHttpServer())
        .patch(`/users/${world.staffA1.sub}/branch`)
        .set(await authHeader(world.adminA))
        .send({ branchId: world.branchA2Id })
        .expect(200);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(401);
    } finally {
      await ctx.prisma!.user.update({
        where: { id: world.staffA1.sub },
        data: { branchId: world.branchA1Id },
      });
    }
  });

  itHttp('refresh rotation binds a new sid and invalidates the previous access token', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const first = await loginAsEmail(email);
    const oldSid = decodeStaffJwt(first.accessToken).sid;

    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(201);

    const body = refreshed.body as AuthLoginResponse;
    const newSid = decodeStaffJwt(body.accessToken).sid;
    expect(newSid).not.toBe(oldSid);

    const oldSession = await ctx.prisma!.authSession.findUnique({
      where: { id: oldSid },
    });
    expect(oldSession?.revokedAt).not.toBeNull();

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${first.accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
  });

  itHttp(
    'refresh-token reuse revokes the session family and invalidates bound access tokens',
    async () => {
      const email = `staff-a1-${world.runId}@tenant-test.invalid`;
      const first = await loginAsEmail(email);
      const rotated = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(201);

      const rotatedBody = rotated.body as AuthLoginResponse;

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(401);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${first.accessToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${rotatedBody.accessToken}`)
        .expect(401);
    },
  );

  itHttp('rejects access tokens with missing or mismatched session id', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const session = await loginAsEmail(email);
    const claims = decodeStaffJwt(session.accessToken);
    const { exp, iat, nbf, ...baseClaims } = claims as StaffJwtPayload & {
      exp?: number;
      iat?: number;
      nbf?: number;
    };

    const wrongSidToken = jwt.sign(
      { ...baseClaims, sid: randomUUID() },
      resolveJwtSecret(),
      { expiresIn: '15m' },
    );
    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${wrongSidToken}`)
      .expect(401);

    const subMismatchToken = jwt.sign(
      { ...baseClaims, sub: randomUUID() },
      resolveJwtSecret(),
      { expiresIn: '15m' },
    );
    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${subMismatchToken}`)
      .expect(401);
  });

  itHttp('rejects access tokens when the bound session is expired', async () => {
    const email = `staff-a1-${world.runId}@tenant-test.invalid`;
    const session = await loginAsEmail(email);
    const sid = decodeStaffJwt(session.accessToken).sid;

    await ctx.prisma!.authSession.update({
      where: { id: sid },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(401);
  });

  itHttp('staff routes reject a patient portal JWT (portal auth unchanged)', async () => {
    const portalToken = jwt.sign(
      {
        principalType: 'PATIENT',
        sub: world.patientAId,
        hospitalId: world.hospitalAId,
      },
      resolveJwtSecret(),
      { expiresIn: '15m' },
    );

    await request(app.getHttpServer())
      .get(`/patients/${world.patientAId}`)
      .set('Authorization', `Bearer ${portalToken}`)
      .expect(401);
  });
});
