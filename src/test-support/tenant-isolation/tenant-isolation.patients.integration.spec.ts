import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — patients (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Hospital A reads its own patient', async () => {
    const world = ctx.world!;
    const patient = await ctx.services!.patients.findOne(
      staffUser(world.adminA),
      world.patientAId,
    );
    expect(patient.id).toBe(world.patientAId);
  });

  itIso('Hospital A cannot read Hospital B patient', async () => {
    await expect(
      ctx.services!.patients.findOne(staffUser(ctx.world!.adminA), ctx.world!.patientBId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot update Hospital B patient', async () => {
    const world = ctx.world!;
    const before = await ctx.prisma!.patient.findUniqueOrThrow({
      where: { id: world.patientBId },
    });
    await expect(
      ctx.services!.patients.update(staffUser(world.adminA), world.patientBId, {
        firstName: 'Hacked',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const after = await ctx.prisma!.patient.findUniqueOrThrow({
      where: { id: world.patientBId },
    });
    expect(after.firstName).toBe(before.firstName);
  });

  itIso('Hospital A cannot access Hospital B patient timeline', async () => {
    await expect(
      ctx.services!.timeline.getTimeline(
        staffUser(ctx.world!.adminA),
        ctx.world!.patientBId,
        {},
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot access Hospital B patient field history', async () => {
    await expect(
      ctx.services!.patients.findFieldHistory(
        staffUser(ctx.world!.adminA),
        ctx.world!.patientBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Branch A1 staff cannot read Branch A2 patient', async () => {
    await expect(
      ctx.services!.patients.findOne(
        staffUser(ctx.world!.staffA1),
        ctx.world!.patientA2Id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});