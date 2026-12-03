import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrescriptionStatus } from '@prisma/client';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — clinical records and attachments (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Hospital A cannot read Hospital B clinical encounter', async () => {
    await expect(
      ctx.services!.clinical.getEncounter(
        staffUser(ctx.world!.adminA),
        ctx.world!.encounterBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot read Hospital B prescription', async () => {
    await expect(
      ctx.services!.clinical.getPrescription(
        staffUser(ctx.world!.adminA),
        ctx.world!.prescriptionBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot download Hospital B attachment', async () => {
    await expect(
      ctx.services!.attachments.getAttachmentContent(
        staffUser(ctx.world!.adminA),
        ctx.world!.attachmentBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot modify Hospital B prescription status', async () => {
    await expect(
      ctx.services!.clinical.updatePrescriptionStatus(
        staffUser(ctx.world!.adminA),
        ctx.world!.prescriptionBId,
        { status: PrescriptionStatus.CANCELLED },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const rx = await ctx.prisma!.prescription.findUniqueOrThrow({
      where: { id: ctx.world!.prescriptionBId },
    });
    expect(rx.status).toBe(PrescriptionStatus.ACTIVE);
  });

  itIso('Branch A2 staff cannot download Branch A1 attachment', async () => {
    await expect(
      ctx.services!.attachments.getAttachmentContent(
        staffUser(ctx.world!.staffA2),
        ctx.world!.attachmentAId,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});