import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — IPD and surgery (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Hospital A cannot access Hospital B IPD admission', async () => {
    await expect(
      ctx.services!.ipd.getAdmission(
        staffUser(ctx.world!.adminA),
        ctx.world!.ipdAdmissionBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot access Hospital B surgery request', async () => {
    await expect(
      ctx.services!.surgery.getRequest(
        staffUser(ctx.world!.adminA),
        ctx.world!.surgeryRequestBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Branch A1 staff cannot access Branch A2 IPD admission', async () => {
    const admissionA2 = await ctx.prisma!.ipdAdmission.create({
      data: {
        hospitalId: ctx.world!.hospitalAId,
        branchId: ctx.world!.branchA2Id,
        patientId: ctx.world!.patientA2Id,
        admissionNumber: `TIA2-IPD-${ctx.world!.runId}`,
        admissionDate: new Date(),
      },
    });
    try {
      await expect(
        ctx.services!.ipd.getAdmission(
          staffUser(ctx.world!.staffA1),
          admissionA2.id,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    } finally {
      await ctx.prisma!.ipdAdmission.delete({ where: { id: admissionA2.id } });
    }
  });
});