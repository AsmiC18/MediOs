import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — appointments and scheduling (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Hospital A cannot read Hospital B appointment', async () => {
    await expect(
      ctx.services!.appointments.findOne(
        staffUser(ctx.world!.adminA),
        ctx.world!.appointmentBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot update Hospital B appointment', async () => {
    await expect(
      ctx.services!.appointments.update(
        staffUser(ctx.world!.adminA),
        ctx.world!.appointmentBId,
        {
          startAt: new Date().toISOString(),
          endAt: new Date(Date.now() + 3600000).toISOString(),
        },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const appt = await ctx.prisma!.appointment.findUniqueOrThrow({
      where: { id: ctx.world!.appointmentBId },
    });
    expect(appt.status).toBe(AppointmentStatus.SCHEDULED);
  });

  itIso('Branch A1 staff cannot access Branch A2 appointment', async () => {
    await expect(
      ctx.services!.appointments.findOne(
        staffUser(ctx.world!.staffA1),
        ctx.world!.appointmentA2Id,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  itIso('Hospital-wide staff can read authorized branches within Hospital A', async () => {
    const a1 = await ctx.services!.appointments.findOne(
      staffUser(ctx.world!.adminA),
      ctx.world!.appointmentA1Id,
    );
    const a2 = await ctx.services!.appointments.findOne(
      staffUser(ctx.world!.adminA),
      ctx.world!.appointmentA2Id,
    );
    expect(a1.id).toBe(ctx.world!.appointmentA1Id);
    expect(a2.id).toBe(ctx.world!.appointmentA2Id);
  });

  itIso('Hospital A cannot access Hospital B scheduling resource', async () => {
    await expect(
      ctx.services!.resources.findOne(
        staffUser(ctx.world!.adminA),
        ctx.world!.resourceBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});