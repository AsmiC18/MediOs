import { INestApplication } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { App } from 'supertest/types';
import { hashStaffPassword } from '../src/auth/staff-password.util';
import { StaffJwtPayload } from '../src/auth/staff-jwt-payload.util';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';
import { TenantIsolationWorld } from '../src/test-support/tenant-isolation/tenant-isolation-world';
import { ensurePermissionsSubset } from '../src/test-support/tenant-isolation/tenant-permissions.util';
import { ensureStaffAuthorizationHeader } from './support/tenant-staff-auth-sessions.util';
import { createTenantIsolationHttpContext } from './support/tenant-isolation-http.harness';

type AuthLoginResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; roleId: string; status: string };
};

const TEST_PASSWORD = 'Phase7SessionPass1!';

describe('Session authorization freshness (HTTP e2e, real login)', () => {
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
          'Isolated medios_test database is required for session auth HTTP e2e.',
        );
      }
      return;
    }
    app = ctx.app;
    world = ctx.world;
    hospitalCode = `TIA-${world.runId}`;

    const dbName = await ctx.prisma!.$queryRaw<{ current_database: string }[]>`
      SELECT current_database()
    `;
    expect(dbName[0]?.current_database).toBe('medios_test');

    await Promise.all([
      setKnownPassword(world.adminA.sub),
      setKnownPassword(world.staffA1.sub),
      setKnownPassword(world.staffRolesReadOnlyA.sub),
      setKnownPassword(world.staffPatientsReadOnlyA.sub),
      setKnownPassword(world.staffUsersManageA.sub),
    ]);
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

  describe('DB-backed access tokens and refresh sessions', () => {
    itHttp(
      'role downgrade immediately blocks privileged routes on the previous access token',
      async () => {
        const email = `roles-read-a-subset-${world.runId}@tenant-test.invalid`;
        const session = await loginAsEmail(email);
        const previousRoleId = world.staffRolesReadOnlyA.roleId;

        try {
          await request(app.getHttpServer())
            .patch(`/users/${world.staffRolesReadOnlyA.sub}/role`)
            .set(await authHeader(world.adminA))
            .send({ roleId: world.disposableRoleAId })
            .expect(200);

          const dbUser = await ctx.prisma!.user.findUniqueOrThrow({
            where: { id: world.staffRolesReadOnlyA.sub },
            select: { roleId: true },
          });
          expect(dbUser.roleId).toBe(world.disposableRoleAId);

          const denied = await request(app.getHttpServer())
            .get('/roles')
            .set('Authorization', `Bearer ${session.accessToken}`);
          expect(denied.status).toBe(401);

          const sessions = await ctx.prisma!.authSession.count({
            where: {
              userId: world.staffRolesReadOnlyA.sub,
              revokedAt: { not: null },
            },
          });
          expect(sessions).toBeGreaterThan(0);
        } finally {
          await ctx.prisma!.user.update({
            where: { id: world.staffRolesReadOnlyA.sub },
            data: { roleId: previousRoleId },
          });
        }
      },
    );

    itHttp(
      'permission removal on the same roleId is enforced without re-login',
      async () => {
        const email = `roles-read-a-subset-${world.runId}@tenant-test.invalid`;
        const session = await loginAsEmail(email);
        await request(app.getHttpServer())
          .get('/roles')
          .set('Authorization', `Bearer ${session.accessToken}`)
          .expect(200);

        await ctx.prisma!.rolePermission.deleteMany({
          where: {
            roleId: world.staffRolesReadOnlyA.roleId,
            permission: { name: 'roles:read' },
          },
        });

        try {
          const denied = await request(app.getHttpServer())
            .get('/roles')
            .set('Authorization', `Bearer ${session.accessToken}`);
          expect(denied.status).toBe(403);
        } finally {
          await ensurePermissionsSubset(
            ctx.prisma!,
            world.staffRolesReadOnlyA.roleId,
            ['roles:read'],
          );
        }
      },
    );

    itHttp('deactivated users receive 401 with previously issued access tokens', async () => {
      const email = `pat-read-a1-subset-${world.runId}@tenant-test.invalid`;
      const session = await loginAsEmail(email);

      await request(app.getHttpServer())
        .patch(`/users/${world.staffPatientsReadOnlyA.sub}/status`)
        .set(await authHeader(world.adminA))
        .send({ status: UserStatus.INACTIVE })
        .expect(200);

      try {
        const denied = await request(app.getHttpServer())
          .get(`/patients/${world.patientAId}`)
          .set('Authorization', `Bearer ${session.accessToken}`);
        expect(denied.status).toBe(401);

        await request(app.getHttpServer())
          .post('/auth/refresh')
          .send({ refreshToken: session.refreshToken })
          .expect(401);
      } finally {
        await ctx.prisma!.user.update({
          where: { id: world.staffPatientsReadOnlyA.sub },
          data: { status: UserStatus.ACTIVE },
        });
      }
    });

    itHttp(
      'branch reassignment applies current DB branch scope on the next request',
      async () => {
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

          await request(app.getHttpServer())
            .get(`/patients/${world.patientA2Id}`)
            .set('Authorization', `Bearer ${session.accessToken}`)
            .expect(401);
        } finally {
          await ctx.prisma!.user.update({
            where: { id: world.staffA1.sub },
            data: { branchId: world.branchA1Id },
          });
        }
      },
    );

    itHttp(
      'hospital reassignment rejects access tokens bound to the previous hospital',
      async () => {
        const email = `staff-a1-${world.runId}@tenant-test.invalid`;
        const session = await loginAsEmail(email);

        try {
          await ctx.prisma!.user.update({
            where: { id: world.staffA1.sub },
            data: { hospitalId: world.hospitalBId },
          });

          const denied = await request(app.getHttpServer())
            .get(`/patients/${world.patientAId}`)
            .set('Authorization', `Bearer ${session.accessToken}`);
          expect(denied.status).toBe(401);
        } finally {
          await ctx.prisma!.user.update({
            where: { id: world.staffA1.sub },
            data: { hospitalId: world.hospitalAId },
          });
        }
      },
    );

    itHttp('revoked refresh sessions cannot obtain new access tokens', async () => {
      const email = `staff-a1-${world.runId}@tenant-test.invalid`;
      const session = await loginAsEmail(email);

      await ctx.prisma!.authSession.updateMany({
        where: { userId: world.staffA1.sub, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokeReason: 'admin_probe',
        },
      });

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(401);
    });

    itHttp('logout revokes refresh and invalidates the bound access token immediately', async () => {
      const email = `staff-a1-${world.runId}@tenant-test.invalid`;
      const session = await loginAsEmail(email);

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ refreshToken: session.refreshToken })
        .expect(201);

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(401);
    });

    itHttp(
      'refresh after DB role change (without UsersService) issues current claims',
      async () => {
        const email = `staff-a1-${world.runId}@tenant-test.invalid`;
        const session = await loginAsEmail(email);
        const previousRoleId = world.staffA1.roleId;

        try {
          await ctx.prisma!.user.update({
            where: { id: world.staffA1.sub },
            data: { roleId: world.disposableRoleAId },
          });

          const refreshed = await request(app.getHttpServer())
            .post('/auth/refresh')
            .send({ refreshToken: session.refreshToken })
            .expect(201);

          const body = refreshed.body as AuthLoginResponse;
          expect(decodeStaffJwt(body.accessToken).roleId).toBe(
            world.disposableRoleAId,
          );

          await request(app.getHttpServer())
            .get('/roles')
            .set('Authorization', `Bearer ${body.accessToken}`)
            .expect(403);
        } finally {
          await ctx.prisma!.user.update({
            where: { id: world.staffA1.sub },
            data: { roleId: previousRoleId },
          });
        }
      },
    );

    itHttp('refresh after admin role change via API is denied (sessions revoked)', async () => {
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
          .post('/auth/refresh')
          .send({ refreshToken: session.refreshToken })
          .expect(401);

        const relogin = await loginAsEmail(email);
        await request(app.getHttpServer())
          .get(`/patients/${world.patientAId}`)
          .set('Authorization', `Bearer ${relogin.accessToken}`)
          .expect(403);
      } finally {
        await ctx.prisma!.user.update({
          where: { id: world.staffA1.sub },
          data: { roleId: previousRoleId },
        });
      }
    });

    itHttp('active user retains legitimate access within current scope', async () => {
      const email = `staff-a1-${world.runId}@tenant-test.invalid`;
      const session = await loginAsEmail(email);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/patients/${world.patientBId}`)
        .set('Authorization', `Bearer ${session.accessToken}`)
        .expect(404);
    });

    itHttp(
      'role assignment subset enforcement uses DB-backed actor role, not stale JWT roleId',
      async () => {
        const email = `users-manage-a1-subset-${world.runId}@tenant-test.invalid`;
        const session = await loginAsEmail(email);
        const previousRoleId = world.staffUsersManageA.roleId;

        try {
          await ensurePermissionsSubset(ctx.prisma!, world.disposableRoleAId, [
            'users:manage',
          ]);
          await ctx.prisma!.user.update({
            where: { id: world.staffUsersManageA.sub },
            data: { roleId: world.disposableRoleAId },
          });

          const escalation = await request(app.getHttpServer())
            .patch(`/users/${world.staffNoPermsA.sub}/role`)
            .set('Authorization', `Bearer ${session.accessToken}`)
            .send({ roleId: world.adminA.roleId });
          expect(escalation.status).toBe(403);
          expect(JSON.stringify(escalation.body)).toMatch(
            /permissions you do not hold/i,
          );
        } finally {
          await ctx.prisma!.user.update({
            where: { id: world.staffUsersManageA.sub },
            data: { roleId: previousRoleId },
          });
        }
      },
    );
  });
});
