import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { FEATURE_NOT_ENABLED_CODE } from '../src/plans/feature-not-enabled.exception';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';
import {
  TenantActor,
  TenantIsolationWorld,
} from '../src/test-support/tenant-isolation/tenant-isolation-world';
import { ensureStaffAuthorizationHeader } from './support/tenant-staff-auth-sessions.util';
import { portalAuthorizationHeader } from './support/portal-auth-http.util';
import { createTenantIsolationHttpContext } from './support/tenant-isolation-http.harness';
import { ReportExportFormat, ReportExportType } from '../src/reports/dto/report-export.dto';
import { ClinicalEncounterStatus } from '@prisma/client';

describe('Tenant isolation — RBAC negative & HTTP gaps (e2e)', () => {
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

  beforeAll(async () => {
    await ctx.connect();
    if (!ctx.dbReady || !ctx.app || !ctx.world) {
      if (isTestDatabaseRequired()) {
        throw new Error(
          'Isolated medios_test database is required for tenant isolation HTTP RBAC e2e.',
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

  const expectInsufficientPermissions = (res: { status: number; body: unknown }) => {
    expect(res.status).toBe(403);
    const body = res.body as { message?: string };
    expect(body.message).toMatch(/Insufficient permissions/i);
  };

  describe('A. RBAC — patient management', () => {
    itHttp('staff without permissions cannot list patients', async () => {
      const res = await request(app.getHttpServer())
        .get('/patients')
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot retrieve a patient', async () => {
      const res = await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('read-only staff cannot PATCH patient; record unchanged', async () => {
      const before = await ctx.prisma!.patient.findUniqueOrThrow({
        where: { id: world.patientAId },
        select: { firstName: true },
      });
      const res = await request(app.getHttpServer())
        .patch(`/patients/${world.patientAId}`)
        .set(await authHeader(world.staffPatientsReadOnlyA))
        .send({ firstName: 'RbacTamper' });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.patient.findUniqueOrThrow({
        where: { id: world.patientAId },
        select: { firstName: true },
      });
      expect(after.firstName).toBe(before.firstName);
    });

    itHttp('read-only staff can still read own-branch patient', async () => {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set(await authHeader(world.staffPatientsReadOnlyA))
        .expect(200)
        .expect((res) => {
          expect(res.body.id).toBe(world.patientAId);
        });
    });
  });

  describe('B. RBAC — appointments and OPD', () => {
    itHttp('staff without permissions cannot read appointments', async () => {
      const res = await request(app.getHttpServer())
        .get(`/appointments/${world.appointmentA1Id}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot update appointments', async () => {
      const before = await ctx.prisma!.appointment.findUniqueOrThrow({
        where: { id: world.appointmentA1Id },
        select: { reason: true },
      });
      const res = await request(app.getHttpServer())
        .patch(`/appointments/${world.appointmentA1Id}`)
        .set(await authHeader(world.staffNoPermsA))
        .send({ reason: 'rbac-deny' });
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.appointment.findUniqueOrThrow({
        where: { id: world.appointmentA1Id },
        select: { reason: true },
      });
      expect(after.reason).toBe(before.reason);
    });

    itHttp('staff without opd:read cannot fetch queue entry', async () => {
      const res = await request(app.getHttpServer())
        .get(`/opd/queue/${world.queueEntryA1Id}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without opd:manage cannot call patient; queue status unchanged', async () => {
      const before = await ctx.prisma!.opdQueueEntry.findUniqueOrThrow({
        where: { id: world.queueEntryA1Id },
        select: { status: true },
      });
      const res = await request(app.getHttpServer())
        .post(`/opd/queue/${world.queueEntryA1Id}/call`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
      const after = await ctx.prisma!.opdQueueEntry.findUniqueOrThrow({
        where: { id: world.queueEntryA1Id },
        select: { status: true },
      });
      expect(after.status).toBe(before.status);
    });
  });

  describe('C. RBAC — clinical records', () => {
    itHttp('staff without permissions cannot read encounter', async () => {
      const res = await request(app.getHttpServer())
        .get(`/clinical/encounters/${world.encounterAId}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot complete encounter; status unchanged', async () => {
      const res = await request(app.getHttpServer())
        .post(`/clinical/encounters/${world.encounterAId}/complete`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
      const row = await ctx.prisma!.clinicalEncounter.findUniqueOrThrow({
        where: { id: world.encounterAId },
        select: { status: true },
      });
      expect(row.status).toBe(ClinicalEncounterStatus.OPEN);
    });
  });

  describe('D. RBAC — billing and payments', () => {
    itHttp('staff without permissions cannot read invoice', async () => {
      const res = await request(app.getHttpServer())
        .get(`/invoices/${world.invoiceAId}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot initiate payment on invoice', async () => {
      const res = await request(app.getHttpServer())
        .post(`/invoices/${world.invoiceAId}/payment`)
        .set(await authHeader(world.staffNoPermsA))
        .send({});
      expectInsufficientPermissions(res);
    });
  });

  describe('E. RBAC — IPD and surgery', () => {
    itHttp('staff without permissions cannot read IPD admission', async () => {
      const res = await request(app.getHttpServer())
        .get(`/ipd/admissions/${world.ipdAdmissionAId}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot read surgery request', async () => {
      const res = await request(app.getHttpServer())
        .get(`/surgery/requests/${world.surgeryRequestAId}`)
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });
  });

  describe('F. RBAC — reports, audit, users, notifications', () => {
    itHttp('staff without permissions cannot access audit list', async () => {
      const res = await request(app.getHttpServer())
        .get('/audit-logs')
        .query({ limit: 10 })
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('reports read without export permission cannot POST exports', async () => {
      const range = recentReportRange();
      const res = await request(app.getHttpServer())
        .post('/reports/exports')
        .set(await authHeader(world.staffReportsReadOnlyA))
        .send({
          type: ReportExportType.FINANCIAL,
          format: ReportExportFormat.JSON,
          ...range,
        });
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot list users', async () => {
      const res = await request(app.getHttpServer())
        .get('/users')
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });

    itHttp('staff without permissions cannot list staff notifications', async () => {
      const res = await request(app.getHttpServer())
        .get('/staff/notifications')
        .set(await authHeader(world.staffNoPermsA));
      expectInsufficientPermissions(res);
    });
  });

  describe('G. Portal cross-patient isolation gaps', () => {
    const portalA = () =>
      portalAuthorizationHeader({
        patientId: world.patientAId,
        hospitalId: world.hospitalAId,
        branchId: world.branchA1Id,
      });

    itHttp('portal patient A cannot retrieve patient B appointment by id', async () => {
      await request(app.getHttpServer())
        .get(`/portal/appointments/${world.appointmentBId}`)
        .set(portalA())
        .expect(404);
    });

    itHttp('portal appointment list for A excludes hospital B appointments', async () => {
      const res = await request(app.getHttpServer())
        .get('/portal/appointments')
        .set(portalA())
        .expect(200);
      const ids = (res.body.items as { id: string }[]).map((row) => row.id);
      expect(ids).not.toContain(world.appointmentBId);
    });

    itHttp('portal clinical records for A exclude patient B encounter', async () => {
      const res = await request(app.getHttpServer())
        .get('/portal/clinical-records')
        .set(portalA())
        .expect(200);
      const items =
        (res.body.items as { encounterId?: string; id?: string }[]) ??
        (res.body.data as { encounterId?: string; id?: string }[]) ??
        [];
      const encounterIds = items.map((row) => row.encounterId ?? row.id);
      expect(encounterIds).not.toContain(world.encounterBId);
    });

    itHttp('portal diagnostics for A exclude patient B data', async () => {
      const res = await request(app.getHttpServer())
        .get('/portal/diagnostics')
        .set(portalA())
        .expect(200);
      const bodyText = JSON.stringify(res.body);
      expect(bodyText).not.toContain(world.patientBId);
    });

    itHttp('portal patient A cannot initiate payment for patient B invoice', async () => {
      await request(app.getHttpServer())
        .post(`/portal/invoices/${world.invoiceBId}/payment`)
        .set(portalA())
        .expect(404);
    });

    itHttp('portal create appointment ignores client patient identity (JWT only)', async () => {
      const res = await request(app.getHttpServer())
        .post('/portal/appointments')
        .set(portalA())
        .send({
          startAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          endAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 3600000).toISOString(),
          resourceIds: [world.resourceAId],
          reason: 'rbac-portal-identity',
          patientId: world.patientBId,
        });
      expect([400, 403, 404, 422]).toContain(res.status);
    });
  });

  describe('H. OPD queue tenant and branch isolation', () => {
    itHttp('Hospital A cannot access Hospital B queue entry (404)', async () => {
      await request(app.getHttpServer())
        .get(`/opd/queue/${world.queueEntryBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('Branch A1 staff cannot access Branch A2 queue entry (403)', async () => {
      await request(app.getHttpServer())
        .get(`/opd/queue/${world.queueEntryA2Id}`)
        .set(await authHeader(world.staffA1))
        .expect(403);
    });

    itHttp('Branch A1 staff denied call on A2 queue; status unchanged', async () => {
      const before = await ctx.prisma!.opdQueueEntry.findUniqueOrThrow({
        where: { id: world.queueEntryA2Id },
        select: { status: true },
      });
      await request(app.getHttpServer())
        .post(`/opd/queue/${world.queueEntryA2Id}/call`)
        .set(await authHeader(world.staffA1))
        .expect(403);
      const after = await ctx.prisma!.opdQueueEntry.findUniqueOrThrow({
        where: { id: world.queueEntryA2Id },
        select: { status: true },
      });
      expect(after.status).toBe(before.status);
    });
  });

  describe('I. Branch-filter forgery', () => {
    itHttp('branch-scoped staff forging branchId cannot widen patient list to A2', async () => {
      const res = await request(app.getHttpServer())
        .get('/patients')
        .query({ branchId: world.branchA2Id, limit: 50 })
        .set(await authHeader(world.staffA1))
        .expect(200);
      const ids = (res.body.data as { id: string }[]).map((row) => row.id);
      expect(ids).toContain(world.patientAId);
      expect(ids).not.toContain(world.patientA2Id);
    });

    itHttp('hospital-wide admin legitimate branch filter returns branch-scoped subset', async () => {
      const res = await request(app.getHttpServer())
        .get('/patients')
        .query({ branchId: world.branchA2Id, limit: 50 })
        .set(await authHeader(world.adminA))
        .expect(200);
      const ids = (res.body.data as { id: string }[]).map((row) => row.id);
      expect(ids).toContain(world.patientA2Id);
      expect(ids).not.toContain(world.patientBId);
    });

    itHttp('branch-scoped staff forging branchId on appointments list cannot see A2 appointment', async () => {
      const res = await request(app.getHttpServer())
        .get('/appointments')
        .query({ branchId: world.branchA2Id })
        .set(await authHeader(world.staffA1))
        .expect(200);
      const ids = (res.body as { id: string }[]).map((row) => row.id);
      expect(ids).not.toContain(world.appointmentA2Id);
    });
  });

  describe('J. Export RBAC and tenant bounds', () => {
    itHttp('staff without export permission cannot create report export', async () => {
      const range = recentReportRange();
      const res = await request(app.getHttpServer())
        .post('/reports/exports')
        .set(await authHeader(world.staffNoPermsA))
        .send({
          type: ReportExportType.FINANCIAL,
          format: ReportExportFormat.JSON,
          ...range,
        });
      expectInsufficientPermissions(res);
    });

    itHttp('authorized export still omits Hospital B invoice marker', async () => {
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
      const bodyText = JSON.stringify(res.body);
      expect(bodyText).not.toContain(`TIB-INV-${world.runId}`);
    });
  });

  describe('K. Feature gate (STARTER vs REPORTING)', () => {
    itHttp('STARTER plan staff with reports:read is denied REPORTING feature', async () => {
      const range = recentReportRange();
      const res = await request(app.getHttpServer())
        .get('/reports/financial/summary')
        .query(range)
        .set(await authHeader(world.starterAdmin));
      expect(res.status).toBe(403);
      const body = res.body as { code?: string; featureKey?: string };
      expect(body.code).toBe(FEATURE_NOT_ENABLED_CODE);
    });

    itHttp('PRO plan hospital admin can read financial summary', async () => {
      const range = recentReportRange();
      await request(app.getHttpServer())
        .get('/reports/financial/summary')
        .query(range)
        .set(await authHeader(world.adminA))
        .expect(200);
    });
  });
});
