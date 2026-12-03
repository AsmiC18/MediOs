import { NotFoundException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import {
  createTenantIsolationContext,
  staffUser,
} from './tenant-isolation.harness';

describe('Tenant isolation — users and notifications (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('Hospital A cannot read Hospital B staff profile', async () => {
    await expect(
      ctx.services!.users.findOne(staffUser(ctx.world!.adminA), ctx.world!.adminB.sub),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  itIso('Hospital A cannot modify Hospital B staff member', async () => {
    const before = await ctx.prisma!.user.findUniqueOrThrow({
      where: { id: ctx.world!.adminB.sub },
    });
    await expect(
      ctx.services!.users.updateStatus(staffUser(ctx.world!.adminA), ctx.world!.adminB.sub, {
        status: UserStatus.SUSPENDED,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const after = await ctx.prisma!.user.findUniqueOrThrow({
      where: { id: ctx.world!.adminB.sub },
    });
    expect(after.status).toBe(before.status);
  });

  itIso('Hospital A staff cannot mark Hospital B in-app notification read', async () => {
    await expect(
      ctx.services!.staffInApp.markRead(
        staffUser(ctx.world!.adminA),
        ctx.world!.staffInAppNotificationBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    const row = await ctx.prisma!.staffInAppNotification.findUniqueOrThrow({
      where: { id: ctx.world!.staffInAppNotificationBId },
    });
    expect(row.readAt).toBeNull();
  });

  itIso('Hospital A cannot resend Hospital B failed email notification', async () => {
    await expect(
      ctx.services!.notificationResend.resendFailedEmail(
        staffUser(ctx.world!.adminA),
        ctx.world!.notificationBId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});