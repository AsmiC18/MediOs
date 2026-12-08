import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { hashStaffPassword } from '../auth/staff-password.util';

jest.mock('../auth/staff-password.util', () => ({
  hashStaffPassword: jest.fn().mockResolvedValue('new-hashed-password'),
}));

describe('UsersService.changeAuthenticatedPassword', () => {
  const actor = {
    sub: 'user-1',
    hospitalId: 'hosp-1',
    branchId: null as string | null,
    roleId: 'role-1',
  };

  const auditLog = jest.fn().mockResolvedValue(undefined);
  const revokeAll = jest.fn().mockResolvedValue(2);
  const authSessionService = {
    revokeAllActiveSessionsForUser: revokeAll,
  };

  let storedHash: string;

  beforeAll(async () => {
    storedHash = await bcrypt.hash('correct-current', 4);
  });

  const buildService = (
    userRow: {
      id: string;
      passwordHash: string;
      status: UserStatus;
      branchId: string | null;
    } | null,
  ) => {
    const userUpdate = jest.fn().mockResolvedValue({});
    const transaction = jest.fn(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        user: { update: userUpdate },
      };
      await fn(tx);
    });
    const findFirst = jest.fn().mockResolvedValue(userRow);
    const prisma = {
      user: { findFirst, update: userUpdate },
      $transaction: transaction,
    };
    const service = new UsersService(
      prisma as never,
      { log: auditLog } as never,
      authSessionService as never,
    );
    return { service, findFirst, transaction };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('updates hash and revokes sessions in one transaction on success', async () => {
    const { service, transaction } = buildService({
      id: 'user-1',
      passwordHash: storedHash,
      status: UserStatus.ACTIVE,
      branchId: null,
    });

    const result = await service.changeAuthenticatedPassword(actor, {
      currentPassword: 'correct-current',
      newPassword: 'new-password-1',
    });

    expect(result).toEqual({ success: true });
    expect(hashStaffPassword).toHaveBeenCalledWith('new-password-1');
    expect(transaction).toHaveBeenCalled();
    expect(revokeAll).toHaveBeenCalledWith(
      'user-1',
      'password_changed',
      expect.any(Object),
    );
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'USER_PASSWORD_CHANGED',
        entityId: 'user-1',
        metadata: {},
      }),
    );
  });

  it('rejects incorrect current password without transaction', async () => {
    const { service, transaction } = buildService({
      id: 'user-1',
      passwordHash: storedHash,
      status: UserStatus.ACTIVE,
      branchId: null,
    });

    await expect(
      service.changeAuthenticatedPassword(actor, {
        currentPassword: 'wrong-current',
        newPassword: 'new-password-1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(transaction).not.toHaveBeenCalled();
    expect(revokeAll).not.toHaveBeenCalled();
  });

  it('rejects matching current and new passwords', async () => {
    const { service, transaction } = buildService({
      id: 'user-1',
      passwordHash: storedHash,
      status: UserStatus.ACTIVE,
      branchId: null,
    });

    await expect(
      service.changeAuthenticatedPassword(actor, {
        currentPassword: 'same-password',
        newPassword: 'same-password',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction).not.toHaveBeenCalled();
  });

  it('scopes user lookup to actor.sub and actor.hospitalId', async () => {
    const { service, findFirst } = buildService({
      id: 'user-1',
      passwordHash: storedHash,
      status: UserStatus.ACTIVE,
      branchId: null,
    });

    await service.changeAuthenticatedPassword(actor, {
      currentPassword: 'correct-current',
      newPassword: 'new-password-1',
    });

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'user-1', hospitalId: 'hosp-1' },
      select: expect.any(Object),
    });
  });
});