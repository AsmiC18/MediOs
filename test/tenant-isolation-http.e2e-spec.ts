import { INestApplication } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { App } from 'supertest/types';
import { resolveJwtSecret } from '../src/common/config/jwt.config';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';
import {
  TenantActor,
  TenantIsolationWorld,
} from '../src/test-support/tenant-isolation/tenant-isolation-world';
import { ensureStaffAuthorizationHeader } from './support/tenant-staff-auth-sessions.util';
import { portalAuthorizationHeader } from './support/portal-auth-http.util';
import { createTenantIsolationHttpContext } from './support/tenant-isolation-http.harness';
import { ReportExportFormat, ReportExportType } from '../src/reports/dto/report-export.dto';

describe('Tenant isolation (HTTP e2e)', () => {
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
          'Isolated medios_test database is required for tenant isolation HTTP e2e.',
        );
      }
      return;
    }
    app = ctx.app;
    world = ctx.world;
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

  describe('A. Authentication and identity', () => {
    itHttp('rejects unauthenticated patient fetch with 401', async () => {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .expect(401);
    });

    itHttp('rejects invalid bearer token with 401', async () => {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', 'Bearer not-a-valid-jwt')
        .expect(401);
    });

    itHttp('rejects expired staff token with 401', async () => {
      const header = await authHeader(world.adminA);
      const activeToken = header.Authorization.replace('Bearer ', '');
      const decoded = jwt.decode(activeToken) as jwt.JwtPayload;
      const { exp, iat, nbf, ...claims } = decoded;
      const token = jwt.sign(claims, resolveJwtSecret(), { expiresIn: -10 });
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });

    itHttp('rejects patient portal token on staff route with 401', async () => {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set(
          portalAuthorizationHeader({
            patientId: world.patientAId,
            hospitalId: world.hospitalAId,
            branchId: world.branchA1Id,
          }),
        )
        .expect(401);
    });

    itHttp('allows Hospital A staff to read own hospital patient', async () => {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientAId}`)
        .set(await authHeader(world.adminA))
        .expect(200)
        .expect((res) => {
          expect(res.body.id).toBe(world.patientAId);
        });
    });
  });

  describe('B. Patients and clinical records', () => {
    itHttp('returns 404 for Hospital B patient (Hospital A staff)', async () => {
      await request(app.getHttpServer())
        .get(`/patients/${world.patientBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('does not mutate Hospital B patient on PATCH (404)', async () => {
      const before = await ctx.prisma!.patient.findUniqueOrThrow({
        where: { id: world.patientBId },
        select: { firstName: true },
      });
      await request(app.getHttpServer())
        .patch(`/patients/${world.patientBId}`)
        .set(await authHeader(world.adminA))
        .send({ firstName: 'HttpTamper' })
        .expect(404);
      const after = await ctx.prisma!.patient.findUniqueOrThrow({
        where: { id: world.patientBId },
        select: { firstName: true },
      });
      expect(after.firstName).toBe(before.firstName);
    });

    itHttp('returns 404 for Hospital B clinical encounter', async () => {
      await request(app.getHttpServer())
        .get(`/clinical/encounters/${world.encounterBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('returns 404 for Hospital B prescription', async () => {
      await request(app.getHttpServer())
        .get(`/clinical/prescriptions/${world.prescriptionBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('returns 404 for Hospital B attachment content', async () => {
      await request(app.getHttpServer())
        .get(`/clinical/attachments/${world.attachmentBId}/content`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });
  });

  describe('C. Billing and payments', () => {
    itHttp('returns 404 for Hospital B invoice', async () => {
      await request(app.getHttpServer())
        .get(`/invoices/${world.invoiceBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('returns 404 for Hospital B payment (staff)', async () => {
      await request(app.getHttpServer())
        .get(`/payments/${world.paymentBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('portal patient A cannot read patient B invoice', async () => {
      await request(app.getHttpServer())
        .get(`/portal/invoices/${world.invoiceBId}`)
        .set(
          portalAuthorizationHeader({
            patientId: world.patientAId,
            hospitalId: world.hospitalAId,
            branchId: world.branchA1Id,
          }),
        )
        .expect(404);
    });

    itHttp('portal patient A cannot read patient B payment', async () => {
      await request(app.getHttpServer())
        .get(`/portal/payments/${world.paymentBId}`)
        .set(
          portalAuthorizationHeader({
            patientId: world.patientAId,
            hospitalId: world.hospitalAId,
            branchId: world.branchA1Id,
          }),
        )
        .expect(404);
    });
  });

  describe('D. Scheduling', () => {
    itHttp('returns 404 for Hospital B appointment', async () => {
      await request(app.getHttpServer())
        .get(`/appointments/${world.appointmentBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('returns 403 for Branch A1 staff on Branch A2 appointment', async () => {
      await request(app.getHttpServer())
        .get(`/appointments/${world.appointmentA2Id}`)
        .set(await authHeader(world.staffA1))
        .expect(403);
    });
  });

  describe('E. IPD and surgery', () => {
    itHttp('returns 404 for Hospital B IPD admission', async () => {
      await request(app.getHttpServer())
        .get(`/ipd/admissions/${world.ipdAdmissionBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('returns 404 for Hospital B surgery request', async () => {
      await request(app.getHttpServer())
        .get(`/surgery/requests/${world.surgeryRequestBId}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });
  });

  describe('F. Users and notifications', () => {
    itHttp('returns 404 for Hospital B staff user profile', async () => {
      await request(app.getHttpServer())
        .get(`/users/${world.adminB.sub}`)
        .set(await authHeader(world.adminA))
        .expect(404);
    });

    itHttp('returns 404 when marking Hospital B staff notification read', async () => {
      await request(app.getHttpServer())
        .patch(`/staff/notifications/${world.staffInAppNotificationBId}/read`)
        .set(await authHeader(world.adminA))
        .expect(404);
      const row = await ctx.prisma!.staffInAppNotification.findUniqueOrThrow({
        where: { id: world.staffInAppNotificationBId },
      });
      expect(row.readAt).toBeNull();
    });
  });

  describe('G. Reports and audit', () => {
    itHttp('returns 403 when branch-scoped staff forges another branch filter', async () => {
      const range = recentReportRange();
      await request(app.getHttpServer())
        .get('/reports/financial/summary')
        .query({ ...range, branchId: world.branchA2Id })
        .set(await authHeader(world.staffA1))
        .expect(403);
    });

    itHttp('audit list for Hospital A excludes Hospital B audit row', async () => {
      const res = await request(app.getHttpServer())
        .get('/audit-logs')
        .query({ limit: 100 })
        .set(await authHeader(world.adminA))
        .expect(200);
      const ids = (res.body.data as { id: string }[]).map((row) => row.id);
      expect(ids).not.toContain(world.auditLogBId);
    });

    itHttp('report export for Hospital A omits Hospital B invoice marker', async () => {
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

  describe('H. Portal', () => {
    itHttp('portal patient A reads own invoice', async () => {
      await request(app.getHttpServer())
        .get(`/portal/invoices/${world.invoiceAId}`)
        .set(
          portalAuthorizationHeader({
            patientId: world.patientAId,
            hospitalId: world.hospitalAId,
            branchId: world.branchA1Id,
          }),
        )
        .expect(200)
        .expect((res) => {
          expect(res.body.id).toBe(world.invoiceAId);
        });
    });

    itHttp('portal prescriptions for patient A exclude patient B data', async () => {
      const res = await request(app.getHttpServer())
        .get('/portal/prescriptions')
        .set(
          portalAuthorizationHeader({
            patientId: world.patientAId,
            hospitalId: world.hospitalAId,
            branchId: world.branchA1Id,
          }),
        )
        .expect(200);
      const items = res.body.items as { id: string }[];
      expect(items.some((row) => row.id === world.prescriptionAId)).toBe(true);
      expect(items.every((row) => row.id !== world.prescriptionBId)).toBe(true);
    });

    itHttp('rejects staff JWT on portal billing route', async () => {
      await request(app.getHttpServer())
        .get(`/portal/invoices/${world.invoiceAId}`)
        .set(await authHeader(world.adminA))
        .expect(401);
    });
  });
});
