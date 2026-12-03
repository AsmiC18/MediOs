import { ForbiddenException } from '@nestjs/common';
import { ReportExportFormat, ReportExportType } from '../../reports/dto/report-export.dto';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — reports and audit logs (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  function recentReportRange(): { from: string; to: string } {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }

  itIso('Hospital A audit listing does not include Hospital B records', async () => {
    const list = await ctx.services!.auditQuery.list(staffUser(ctx.world!.adminA), {
      limit: 100,
    });
    const ids = list.data.map((row) => row.id);
    expect(ids).not.toContain(ctx.world!.auditLogBId);
  });

  itIso('Hospital A cannot export Hospital B audit row via entity filter', async () => {
    const exported = await ctx.services!.auditQuery.fetchAllForExport(
      staffUser(ctx.world!.adminA),
      { entityId: ctx.world!.hospitalBId },
      500,
    );
    expect(exported.rows.some((row) => row.id === ctx.world!.auditLogBId)).toBe(
      false,
    );
  });

  itIso('Branch A1 staff cannot forge Branch A2 filter on financial report', async () => {
    const range = recentReportRange();
    await expect(
      ctx.services!.reports.getFinancialSummary(staffUser(ctx.world!.staffA1), {
        ...range,
        branchId: ctx.world!.branchA2Id,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  itIso('Hospital A financial export does not include Hospital B invoice numbers', async () => {
    const world = ctx.world!;
    const range = recentReportRange();
    const exported = await ctx.services!.reports.exportReport(
      staffUser(world.adminA),
      {
        type: ReportExportType.FINANCIAL,
        format: ReportExportFormat.JSON,
        ...range,
      },
    );
    expect(exported.type).toBe('json');
    const bodyText = JSON.stringify(exported.body);
    expect(bodyText).not.toContain(`TIB-INV-${world.runId}`);
  });
});