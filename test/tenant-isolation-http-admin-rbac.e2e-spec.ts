import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { HospitalDepartmentKey } from '@prisma/client';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';
import {
  TenantActor,
  TenantIsolationWorld,
} from '../src/test-support/tenant-isolation/tenant-isolation-world';
import { ensureStaffAuthorizationHeader } from './support/tenant-staff-auth-sessions.util';
import { createTenantIsolationHttpContext } from './support/tenant-isolation-http.harness';
import {
  AuditLogExportFormat,
} from '../src/audit/dto/audit-log-export.dto';
import {
  ReportExportFormat,
  ReportExportType,
} from '../src/reports/dto/report-export.dto';

describe('Administrative RBAC and privilege escalation (HTTP e2e)', () => {
  const ctx = createTenantIsolationHttpContext();
  let app: INestApplication<App>;
  let world: TenantIsolationWorld;

  const authHeader = (actor: TenantActor) =>
    ensureStaffAuthorizationHeader(ctx.prisma!, ctx.staffSessionIds!, {
      sub: actor.sub,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId,
      roleId: actor.roleId,
      role: 'TENANT_TEST',
    });

  const recentReportRange = () => {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  };

  const expectInsufficientPermissions = (res: { status: number; body: unknown }) => {
    expect(res.status).toBe(403);
    const body = res.body as { message?: string };
    expect(body.message).toMatch(/Insufficient permissions/i);
  };

  const roleHasPermission = async (roleId: string, permissionName: string) => {
    const link = await ctx.prisma!.rolePermission.findFirst({
      where: { roleId, permission: { name: permissionName } },
    });
    return link !== null;
  };

  const userHasPermissionViaRole = async (
    userId: string,
    permissionName: string,
  ) => {
    const user = await ctx.prisma!.user.findUniqueOrThrow({
      where: { id: userId },
      select: { roleId: true },
    });
    return roleHasPermission(user.roleId, permissionName);
  };

  const expectRoleAssignmentForbidden = (res: { status: number; body: unknown }) => {
    expect(res.status).toBe(403);
    const body = res.body as { message?: string };
    expect(body.message).toMatch(/permissions you do not hold/i);
  };

  const restoreUserRole = async (userId: string, roleId: string) => {
    await ctx.prisma!.user.update({
      where: { id: userId },
      data: { roleId },
    });
  };

  beforeAll(async () => {
    await ctx.connect();
    if (!ctx.dbReady || !ctx.app || !ctx.world) {
      if (isTestDatabaseRequired()) {
        throw new Error(
          'Isolated medios_test database is required for administrative RBAC HTTP e2e.',
        );
      }
      return;
    }
    app = ctx.app;
    world = ctx.world;

    const dbName = await ctx.prisma!.$queryRaw<{ current_database: string }[]>`
      SELECT current_database()
    `;
    expect(dbName[0]?.current_database).toBe('medios_test');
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

  describe('A. Roles and permissions', () => {
    itHttp('roles:read without roles:manage cannot create roles', async () => {
      const before = await ctx.prisma!.role.count({
        where: { hospitalId: world.hospitalAId },
      });
      const res = await request(app.getHttpServer())
        .post('/roles')
        .set(await authHeader(world.staffRolesReadOnlyA))
        .send({ name: `RBAC-Probe-${world.runId}` });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.role.count({
        where: { hospitalId: world.hospitalAId },
      });
      expect(after).toBe(before);
    });

    itHttp('roles:read without roles:manage cannot replace role permissions', async () => {
      const before = await ctx.prisma!.rolePermission.count({
        where: { roleId: world.disposableRoleAId },
      });
      const res = await request(app.getHttpServer())
        .put(`/roles/${world.disposableRoleAId}/permissions`)
        .set(await authHeader(world.staffRolesReadOnlyA))
        .send({ permissionNames: ['patients:read'] });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.rolePermission.count({
        where: { roleId: world.disposableRoleAId },
      });
      expect(after).toBe(before);
    });

    itHttp('Hospital A cannot modify Hospital B role permissions (404)', async () => {
      const res = await request(app.getHttpServer())
        .put(`/roles/${world.adminB.roleId}/permissions`)
        .set(await authHeader(world.adminA))
        .send({ permissionNames: ['patients:read'] });
      expect(res.status).toBe(404);
    });

    itHttp('authorized admin can list roles in own hospital', async () => {
      await request(app.getHttpServer())
        .get('/roles')
        .set(await authHeader(world.staffRolesReadOnlyA))
        .expect(200)
        .expect((res) => {
          const ids = (res.body as { id: string }[]).map((r) => r.id);
          expect(ids).toContain(world.adminA.roleId);
          expect(ids).not.toContain(world.adminB.roleId);
        });
    });

    itHttp('authorized admin can create and delete a disposable role', async () => {
      const name = `PH6-OK-${world.runId}`;
      const createRes = await request(app.getHttpServer())
        .post('/roles')
        .set(await authHeader(world.adminA))
        .send({ name, description: 'phase6 positive' })
        .expect(201);
      const createdId = (createRes.body as { id: string }).id;
      await request(app.getHttpServer())
        .delete(`/roles/${createdId}`)
        .set(await authHeader(world.adminA))
        .expect(200);
    });

    itHttp('without roles:manage cannot delete a role', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/roles/${world.disposableRoleAId}`)
        .set(await authHeader(world.staffRolesReadOnlyA));
      expectInsufficientPermissions(res);
      const stillThere = await ctx.prisma!.role.findUnique({
        where: { id: world.disposableRoleAId },
      });
      expect(stillThere).not.toBeNull();
    });
  });

  describe('B. Hospital and branch administration', () => {
    itHttp('without hospitals:manage cannot PATCH own hospital', async () => {
      const before = await ctx.prisma!.hospital.findUniqueOrThrow({
        where: { id: world.hospitalAId },
        select: { name: true },
      });
      const res = await request(app.getHttpServer())
        .patch('/hospitals/me')
        .set(await authHeader(world.staffHospitalsReadOnlyA))
        .send({ name: 'HospitalTamper' });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.hospital.findUniqueOrThrow({
        where: { id: world.hospitalAId },
        select: { name: true },
      });
      expect(after.name).toBe(before.name);
    });

    itHttp('Hospital A cannot PATCH Hospital B settings (403)', async () => {
      const before = await ctx.prisma!.hospital.findUniqueOrThrow({
        where: { id: world.hospitalBId },
        select: { name: true },
      });
      const res = await request(app.getHttpServer())
        .patch(`/hospitals/${world.hospitalBId}`)
        .set(await authHeader(world.adminA))
        .send({ name: 'CrossHospitalTamper' });
      expect(res.status).toBe(403);
      const after = await ctx.prisma!.hospital.findUniqueOrThrow({
        where: { id: world.hospitalBId },
        select: { name: true },
      });
      expect(after.name).toBe(before.name);
    });

    itHttp('without branches:manage cannot update branch configuration', async () => {
      const before = await ctx.prisma!.branch.findUniqueOrThrow({
        where: { id: world.branchA1Id },
        select: { name: true },
      });
      const res = await request(app.getHttpServer())
        .patch(`/branches/${world.branchA1Id}`)
        .set(await authHeader(world.staffHospitalsReadOnlyA))
        .send({ name: 'BranchTamper' });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.branch.findUniqueOrThrow({
        where: { id: world.branchA1Id },
        select: { name: true },
      });
      expect(after.name).toBe(before.name);
    });

    itHttp('Hospital A cannot upsert Hospital B email config (403)', async () => {
      const res = await request(app.getHttpServer())
        .put(`/hospitals/${world.hospitalBId}/email-config`)
        .set(await authHeader(world.adminA))
        .send({
          fromName: 'Evil',
          fromEmail: 'evil@tenant-test.invalid',
          enabled: false,
        });
      expect(res.status).toBe(403);
    });

    itHttp('without hospitals:razorpay:manage cannot rotate razorpay webhook token', async () => {
      const res = await request(app.getHttpServer())
        .post('/hospitals/me/razorpay-config/rotate-webhook-token')
        .set(await authHeader(world.staffHospitalsReadOnlyA));
      expectInsufficientPermissions(res);
    });

    itHttp('Hospital A cannot rotate Hospital B Razorpay webhook token (403)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/hospitals/${world.hospitalBId}/razorpay-config/rotate-webhook-token`)
        .set(await authHeader(world.adminA));
      expect(res.status).toBe(403);
    });

    itHttp('hospitals:read can GET own hospital configuration', async () => {
      await request(app.getHttpServer())
        .get('/hospitals/me')
        .set(await authHeader(world.staffHospitalsReadOnlyA))
        .expect(200)
        .expect((res) => {
          expect(res.body.id).toBe(world.hospitalAId);
        });
    });
  });

  describe('C. Plans and department toggles', () => {
    itHttp('without plans:manage cannot create plans', async () => {
      const before = await ctx.prisma!.plan.count();
      const res = await request(app.getHttpServer())
        .post('/plans')
        .set(await authHeader(world.staffPlansReadOnlyA))
        .send({
          code: `PH6-${world.runId}`,
          name: 'Probe plan',
          description: 'denied',
        });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.plan.count();
      expect(after).toBe(before);
    });

    itHttp('Hospital A cannot assign plan to Hospital B (403)', async () => {
      const proPlan = await ctx.prisma!.plan.findFirst({
        where: { code: 'PRO', isActive: true },
      });
      expect(proPlan).toBeTruthy();
      const before = await ctx.prisma!.hospitalPlan.findFirst({
        where: { hospitalId: world.hospitalBId, isActive: true },
      });
      const res = await request(app.getHttpServer())
        .put(`/hospitals/${world.hospitalBId}/plan`)
        .set(await authHeader(world.adminA))
        .send({ planId: proPlan!.id });
      expect(res.status).toBe(403);
      const after = await ctx.prisma!.hospitalPlan.findFirst({
        where: { hospitalId: world.hospitalBId, isActive: true },
      });
      expect(after?.planId).toBe(before?.planId);
    });

    itHttp('without plans:manage cannot change department toggles', async () => {
      const before = await ctx.prisma!.hospitalDepartmentToggle.findUnique({
        where: {
          hospitalId_departmentKey: {
            hospitalId: world.hospitalAId,
            departmentKey: HospitalDepartmentKey.OPD,
          },
        },
      });
      const res = await request(app.getHttpServer())
        .put(`/hospitals/${world.hospitalAId}/department-toggles`)
        .set(await authHeader(world.staffPlansReadOnlyA))
        .send({ departmentKey: HospitalDepartmentKey.OPD, enabled: false });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.hospitalDepartmentToggle.findUnique({
        where: {
          hospitalId_departmentKey: {
            hospitalId: world.hospitalAId,
            departmentKey: HospitalDepartmentKey.OPD,
          },
        },
      });
      expect(after?.enabled ?? true).toBe(before?.enabled ?? true);
    });

    itHttp('plans:read can read own hospital plan', async () => {
      await request(app.getHttpServer())
        .get(`/hospitals/${world.hospitalAId}/plan`)
        .set(await authHeader(world.staffPlansReadOnlyA))
        .expect(200)
        .expect((res) => {
          expect(res.body.hospitalId).toBe(world.hospitalAId);
        });
    });

    itHttp('without plans:manage cannot assign plan to own hospital', async () => {
      const active = await ctx.prisma!.hospitalPlan.findFirst({
        where: { hospitalId: world.hospitalAId, isActive: true },
      });
      expect(active).toBeTruthy();
      const res = await request(app.getHttpServer())
        .put(`/hospitals/${world.hospitalAId}/plan`)
        .set(await authHeader(world.staffPlansReadOnlyA))
        .send({ planId: active!.planId });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.hospitalPlan.findFirst({
        where: { hospitalId: world.hospitalAId, isActive: true },
      });
      expect(after?.planId).toBe(active!.planId);
    });
  });

  describe('D. Audit and report exports', () => {
    itHttp('without audit:export cannot export audit logs', async () => {
      const res = await request(app.getHttpServer())
        .post('/audit-logs/export')
        .set(await authHeader(world.staffRolesReadOnlyA))
        .send({ format: AuditLogExportFormat.JSON });
      expectInsufficientPermissions(res);
    });

    itHttp('authorized audit export omits Hospital B audit rows', async () => {
      const res = await request(app.getHttpServer())
        .post('/audit-logs/export')
        .set(await authHeader(world.adminA))
        .send({ format: AuditLogExportFormat.JSON })
        .expect(201);
      const bodyText = JSON.stringify(res.body);
      expect(bodyText).not.toContain(world.auditLogBId);
    });

    itHttp('branch export cannot widen scope via forged branchId filter', async () => {
      const res = await request(app.getHttpServer())
        .post('/audit-logs/export')
        .set(await authHeader(world.staffAuditExportA1))
        .send({
          format: AuditLogExportFormat.JSON,
          branchId: world.branchA2Id,
        })
        .expect(201);
      const rows =
        (res.body as { data: { branchId: string | null }[] }).data ?? [];
      for (const row of rows) {
        expect(row.branchId === null || row.branchId === world.branchA1Id).toBe(
          true,
        );
      }
    });

    itHttp('without insurance:reports:export cannot export insurance report', async () => {
      const range = recentReportRange();
      const res = await request(app.getHttpServer())
        .post('/reports/exports')
        .set(await authHeader(world.staffReportsReadOnlyA))
        .send({
          type: ReportExportType.INSURANCE_AGEING,
          format: ReportExportFormat.JSON,
          ...range,
        });
      expectInsufficientPermissions(res);
    });

    itHttp('without reports:export cannot export GST report', async () => {
      const range = recentReportRange();
      const res = await request(app.getHttpServer())
        .post('/reports/exports')
        .set(await authHeader(world.staffAuditExportA1))
        .send({
          type: ReportExportType.GST,
          format: ReportExportFormat.JSON,
          ...range,
        });
      expectInsufficientPermissions(res);
    });

    itHttp('authorized financial export still omits Hospital B invoice marker', async () => {
      const range = recentReportRange();
      const res = await request(app.getHttpServer())
        .post('/reports/exports')
        .set(await authHeader(world.adminA))
        .send({
          type: ReportExportType.FINANCIAL,
          format: ReportExportFormat.JSON,
          ...range,
        })
        .expect(201);
      expect(JSON.stringify(res.body)).not.toContain(`TIB-INV-${world.runId}`);
    });
  });

  describe('E. Privilege escalation probes (PATCH /users/:id/role)', () => {
    itHttp('user without roles:manage cannot grant roles:manage on a role', async () => {
      const res = await request(app.getHttpServer())
        .put(`/roles/${world.disposableRoleAId}/permissions`)
        .set(await authHeader(world.staffUsersManageA))
        .send({
          permissionNames: ['roles:manage', 'users:read'],
        });
      expectInsufficientPermissions(res);
      expect(await roleHasPermission(world.disposableRoleAId, 'roles:manage')).toBe(
        false,
      );
    });

    itHttp('Hospital A cannot assign role to Hospital B user (404)', async () => {
      const before = await ctx.prisma!.user.findUniqueOrThrow({
        where: { id: world.adminB.sub },
        select: { roleId: true },
      });
      const res = await request(app.getHttpServer())
        .patch(`/users/${world.adminB.sub}/role`)
        .set(await authHeader(world.adminA))
        .send({ roleId: world.adminA.roleId });
      expect(res.status).toBe(404);
      const after = await ctx.prisma!.user.findUniqueOrThrow({
        where: { id: world.adminB.sub },
        select: { roleId: true },
      });
      expect(after.roleId).toBe(before.roleId);
    });

    itHttp('users:manage-only cannot self-assign hospital admin role (roles:manage probe)', async () => {
      const targetUserId = world.staffUsersManageA.sub;
      const originalRoleId = world.staffUsersManageA.roleId;
      const beforeHadRolesManage = await userHasPermissionViaRole(
        targetUserId,
        'roles:manage',
      );
      expect(beforeHadRolesManage).toBe(false);
      expect(await roleHasPermission(world.adminA.roleId, 'roles:manage')).toBe(
        true,
      );

      let res!: { status: number; body: unknown };
      let afterHadRolesManage = false;
      try {
        res = await request(app.getHttpServer())
          .patch(`/users/${targetUserId}/role`)
          .set(await authHeader(world.staffUsersManageA))
          .send({ roleId: world.adminA.roleId });
        afterHadRolesManage = await userHasPermissionViaRole(
          targetUserId,
          'roles:manage',
        );
      } finally {
        await restoreUserRole(targetUserId, originalRoleId);
      }
      expectRoleAssignmentForbidden(res);
      expect(afterHadRolesManage).toBe(false);
      expect(await userHasPermissionViaRole(targetUserId, 'roles:manage')).toBe(
        false,
      );
    });

    itHttp('users:manage-only cannot assign another user hospital admin role', async () => {
      const targetUserId = world.staffNoPermsA.sub;
      const originalRoleId = world.staffNoPermsA.roleId;
      const beforeHadRolesManage = await userHasPermissionViaRole(
        targetUserId,
        'roles:manage',
      );
      expect(beforeHadRolesManage).toBe(false);

      let res!: { status: number; body: unknown };
      let afterHadRolesManage = false;
      try {
        res = await request(app.getHttpServer())
          .patch(`/users/${targetUserId}/role`)
          .set(await authHeader(world.staffUsersManageA))
          .send({ roleId: world.adminA.roleId });
        afterHadRolesManage = await userHasPermissionViaRole(
          targetUserId,
          'roles:manage',
        );
      } finally {
        await restoreUserRole(targetUserId, originalRoleId);
      }
      expectRoleAssignmentForbidden(res);
      expect(afterHadRolesManage).toBe(false);
      expect(await userHasPermissionViaRole(targetUserId, 'roles:manage')).toBe(
        false,
      );
    });

    itHttp('users:manage can assign permission-subset role to another user', async () => {
      const targetUserId = world.staffNoPermsA.sub;
      const originalRoleId = world.staffNoPermsA.roleId;
      const targetRoleId = world.disposableRoleAId;
      expect(await roleHasPermission(targetRoleId, 'roles:manage')).toBe(false);

      try {
        const res = await request(app.getHttpServer())
          .patch(`/users/${targetUserId}/role`)
          .set(await authHeader(world.staffUsersManageA))
          .send({ roleId: targetRoleId });
        expect(res.status).toBe(200);
        const after = await ctx.prisma!.user.findUniqueOrThrow({
          where: { id: targetUserId },
          select: { roleId: true },
        });
        expect(after.roleId).toBe(targetRoleId);
      } finally {
        await restoreUserRole(targetUserId, originalRoleId);
      }
    });

    itHttp('authorized admin can assign privileged role within hospital', async () => {
      const targetUserId = world.staffNoPermsA.sub;
      const originalRoleId = world.staffNoPermsA.roleId;
      const privilegedRoleId = world.staffPatientsReadOnlyA.roleId;

      try {
        const res = await request(app.getHttpServer())
          .patch(`/users/${targetUserId}/role`)
          .set(await authHeader(world.adminA))
          .send({ roleId: privilegedRoleId });
        expect(res.status).toBe(200);
        const after = await ctx.prisma!.user.findUniqueOrThrow({
          where: { id: targetUserId },
          select: { roleId: true },
        });
        expect(after.roleId).toBe(privilegedRoleId);
      } finally {
        await restoreUserRole(targetUserId, originalRoleId);
      }
    });

    itHttp('user without users:manage cannot assign roles via PATCH /users/:id/role', async () => {
      const originalRoleId = world.staffNoPermsA.roleId;
      const res = await request(app.getHttpServer())
        .patch(`/users/${world.staffNoPermsA.sub}/role`)
        .set(await authHeader(world.staffNoPermsA))
        .send({ roleId: world.adminA.roleId });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.user.findUniqueOrThrow({
        where: { id: world.staffNoPermsA.sub },
        select: { roleId: true },
      });
      expect(after.roleId).toBe(originalRoleId);
      expect(await userHasPermissionViaRole(world.staffNoPermsA.sub, 'roles:manage')).toBe(
        false,
      );
    });

    itHttp('user without users:manage cannot self-elevate to admin role', async () => {
      const originalRoleId = world.staffNoPermsA.roleId;
      const res = await request(app.getHttpServer())
        .patch(`/users/${world.staffNoPermsA.sub}/role`)
        .set(await authHeader(world.staffNoPermsA))
        .send({ roleId: world.adminA.roleId });
      expectInsufficientPermissions(res);
      await restoreUserRole(world.staffNoPermsA.sub, originalRoleId);
    });

    itHttp('branch-scoped user cannot change hospital via PATCH profile hospitalId forgery', async () => {
      const before = await ctx.prisma!.user.findUniqueOrThrow({
        where: { id: world.staffA1.sub },
        select: { hospitalId: true, branchId: true },
      });
      const res = await request(app.getHttpServer())
        .patch(`/users/${world.staffA1.sub}`)
        .set(await authHeader(world.adminA))
        .send({ hospitalId: world.hospitalBId, branchId: world.branchB1Id });
      expect([400, 403, 404, 422]).toContain(res.status);
      const after = await ctx.prisma!.user.findUniqueOrThrow({
        where: { id: world.staffA1.sub },
        select: { hospitalId: true, branchId: true },
      });
      expect(after.hospitalId).toBe(before.hospitalId);
      expect(after.branchId).toBe(before.branchId);
    });
  });
});
