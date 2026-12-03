import { StaffInAppNotificationService } from './staff-in-app-notification.service';

describe('StaffInAppNotificationService', () => {
  const user = { sub: 'user-1', hospitalId: 'h1', branchId: 'b1' as string | null };

  it('lists notifications for the user with pagination metadata', async () => {
    const rows = [
      { id: 'n2', hospitalId: 'h1', userId: 'user-1', readAt: null, createdAt: new Date() },
      { id: 'n1', hospitalId: 'h1', userId: 'user-1', readAt: new Date(), createdAt: new Date() },
    ];
    const prisma = {
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
      staffInAppNotification: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue(rows),
      },
    };

    const service = new StaffInAppNotificationService(prisma as never);
    const result = await service.listForUser(user, { page: 1, limit: 50 });

    expect(prisma.staffInAppNotification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hospitalId: 'h1', userId: 'user-1' }),
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 50,
      }),
    );
    expect(result.data).toEqual(rows);
    expect(result.meta).toEqual({ total: 2, page: 1, limit: 50, totalPages: 1 });
  });

  it('createFromDispatch does not enforce uniqueness at the application layer', async () => {
    const create = jest
      .fn()
      .mockResolvedValueOnce({ id: 'n1' })
      .mockResolvedValueOnce({ id: 'n2' });
    const prisma = { staffInAppNotification: { create } };
    const service = new StaffInAppNotificationService(prisma as never);
    const input = {
      hospitalId: 'h1',
      userId: 'user-1',
      category: 'test',
      title: 'One',
      body: 'Body',
    };

    await service.createFromDispatch(input);
    await service.createFromDispatch({ ...input, title: 'Two' });

    expect(create).toHaveBeenCalledTimes(2);
  });
});