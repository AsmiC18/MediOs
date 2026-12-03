import { UnauthorizedException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { PATIENT_PRINCIPAL_TYPE } from '../portal/portal.types';
import { StaffJwtPayload } from './staff-jwt-payload.util';
import { loadStaffJwtUserFromDatabase } from './staff-jwt-validation.util';

describe('loadStaffJwtUserFromDatabase', () => {
  const hospitalId = 'hospital-1';
  const roleId = 'role-1';
  const userId = 'user-1';
  const sid = 'session-1';

  const basePayload: StaffJwtPayload = {
    sub: userId,
    sid,
    hospitalId,
    branchId: 'branch-1',
    roleId,
    role: 'OLD_ROLE_NAME',
  };

  const mockUserRow = (overrides?: {
    status?: UserStatus;
    branchId?: string | null;
    roleId?: string;
    hospitalId?: string;
    roleName?: string;
    roleHospitalId?: string;
    missingRole?: boolean;
  }) => {
    if (overrides?.missingRole) {
      return null;
    }
    return {
      id: userId,
      status: overrides?.status ?? UserStatus.ACTIVE,
      hospitalId: overrides?.hospitalId ?? hospitalId,
      branchId:
        overrides?.branchId === undefined ? 'branch-1' : overrides.branchId,
      roleId: overrides?.roleId ?? roleId,
      role: {
        name: overrides?.roleName ?? 'CURRENT_ROLE',
        hospitalId: overrides?.roleHospitalId ?? hospitalId,
      },
    };
  };

  const mockSessionRow = (overrides?: {
    revokedAt?: Date | null;
    expiresAt?: Date;
    userId?: string;
    hospitalId?: string;
    user?: ReturnType<typeof mockUserRow>;
    missing?: boolean;
  }) => {
    if (overrides?.missing) {
      return null;
    }
    return {
      id: sid,
      userId: overrides?.userId ?? userId,
      hospitalId: overrides?.hospitalId ?? hospitalId,
      revokedAt:
        overrides?.revokedAt === undefined ? null : overrides.revokedAt,
      expiresAt:
        overrides?.expiresAt ?? new Date(Date.now() + 60 * 60 * 1000),
      user: overrides?.user ?? mockUserRow(),
    };
  };

  const createPrisma = (findUnique: jest.Mock) => ({
    authSession: { findUnique },
  });

  it('returns DB-backed principal for active session and user', async () => {
    const findUnique = jest.fn().mockResolvedValue(mockSessionRow());
    const result = await loadStaffJwtUserFromDatabase(
      createPrisma(findUnique) as never,
      basePayload,
    );
    expect(result).toEqual({
      sub: userId,
      hospitalId,
      branchId: 'branch-1',
      roleId,
      role: 'CURRENT_ROLE',
    });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: sid } }),
    );
  });

  it('allows hospital-wide users with branchId null', async () => {
    const findUnique = jest
      .fn()
      .mockResolvedValue(
        mockSessionRow({ user: mockUserRow({ branchId: null }) }),
      );
    const result = await loadStaffJwtUserFromDatabase(
      createPrisma(findUnique) as never,
      { ...basePayload, branchId: 'stale-branch' },
    );
    expect(result.branchId).toBeNull();
  });

  it('rejects missing sid', async () => {
    const findUnique = jest.fn();
    await expect(
      loadStaffJwtUserFromDatabase(createPrisma(findUnique) as never, {
        ...basePayload,
        sid: '',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('rejects missing session', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    await expect(
      loadStaffJwtUserFromDatabase(
        createPrisma(findUnique) as never,
        basePayload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects revoked session', async () => {
    const findUnique = jest
      .fn()
      .mockResolvedValue(mockSessionRow({ revokedAt: new Date() }));
    await expect(
      loadStaffJwtUserFromDatabase(
        createPrisma(findUnique) as never,
        basePayload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects expired session', async () => {
    const findUnique = jest
      .fn()
      .mockResolvedValue(
        mockSessionRow({
          expiresAt: new Date(Date.now() - 60_000),
        }),
      );
    await expect(
      loadStaffJwtUserFromDatabase(
        createPrisma(findUnique) as never,
        basePayload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects session user mismatch', async () => {
    const findUnique = jest
      .fn()
      .mockResolvedValue(mockSessionRow({ userId: 'other-user' }));
    await expect(
      loadStaffJwtUserFromDatabase(
        createPrisma(findUnique) as never,
        basePayload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects inactive user', async () => {
    const findUnique = jest.fn().mockResolvedValue(
      mockSessionRow({
        user: mockUserRow({ status: UserStatus.INACTIVE }),
      }),
    );
    await expect(
      loadStaffJwtUserFromDatabase(
        createPrisma(findUnique) as never,
        basePayload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects hospital claim mismatch', async () => {
    const findUnique = jest.fn().mockResolvedValue(mockSessionRow());
    await expect(
      loadStaffJwtUserFromDatabase(createPrisma(findUnique) as never, {
        ...basePayload,
        hospitalId: 'other-hospital',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('uses current roleId from database', async () => {
    const newRoleId = 'role-updated';
    const findUnique = jest.fn().mockResolvedValue(
      mockSessionRow({
        user: mockUserRow({ roleId: newRoleId }),
      }),
    );
    const result = await loadStaffJwtUserFromDatabase(
      createPrisma(findUnique) as never,
      { ...basePayload, roleId: 'stale-role' },
    );
    expect(result.roleId).toBe(newRoleId);
  });

  it('rejects invalid role association', async () => {
    const findUnique = jest.fn().mockResolvedValue(
      mockSessionRow({
        user: mockUserRow({ roleHospitalId: 'wrong-hospital' }),
      }),
    );
    await expect(
      loadStaffJwtUserFromDatabase(
        createPrisma(findUnique) as never,
        basePayload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects patient portal principal type', async () => {
    const findUnique = jest.fn();
    await expect(
      loadStaffJwtUserFromDatabase(createPrisma(findUnique) as never, {
        ...basePayload,
        principalType: PATIENT_PRINCIPAL_TYPE,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findUnique).not.toHaveBeenCalled();
  });
});