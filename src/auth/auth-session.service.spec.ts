import { AuthSessionService } from './auth-session.service';

describe('AuthSessionService', () => {
  const userId = 'user-1';

  it('revokeAllActiveSessionsForUser revokes only active sessions for that user', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    const prisma = { authSession: { updateMany } };
    const service = new AuthSessionService(prisma as never);

    const count = await service.revokeAllActiveSessionsForUser(
      userId,
      'user_role_changed',
    );

    expect(count).toBe(2);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId, revokedAt: null },
        data: expect.objectContaining({
          revokeReason: 'user_role_changed',
          revokedAt: expect.any(Date),
        }),
      }),
    );
  });

  it('revokeAllActiveSessionsForUser forwards transaction client when provided', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = { authSession: { updateMany } };
    const prisma = { authSession: { updateMany: jest.fn() } };
    const service = new AuthSessionService(prisma as never);

    await service.revokeAllActiveSessionsForUser(
      userId,
      'user_branch_changed',
      tx as never,
    );

    expect(updateMany).toHaveBeenCalled();
    expect(prisma.authSession.updateMany).not.toHaveBeenCalled();
  });
});