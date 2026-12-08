import { UsersService } from './users.service';

describe('UsersService.getAuthenticatedProfile', () => {
  const actor = {
    sub: 'user-1',
    hospitalId: 'hosp-1',
    branchId: null as string | null,
    roleId: 'role-1',
    role: 'STAFF',
  };

  const profileRow = {
    id: 'user-1',
    hospitalId: 'hosp-1',
    branchId: null,
    roleId: 'role-1',
    name: 'Test User',
    email: 'test@example.com',
    phone: null,
    status: 'ACTIVE',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-02'),
    role: { name: 'STAFF' },
  };

  it('returns own profile and sorted role permissions for actor.sub', async () => {
    const findFirst = jest.fn().mockResolvedValue(profileRow);
    const rolePermissionFindMany = jest
      .fn()
      .mockResolvedValue([
        { permission: { name: 'patients:read' } },
        { permission: { name: 'opd:read' } },
      ]);
    const prisma = {
      user: { findFirst },
      rolePermission: { findMany: rolePermissionFindMany },
    };
    const service = new UsersService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    const result = await service.getAuthenticatedProfile(actor);

    expect(findFirst).toHaveBeenCalledWith({
      where: { id: 'user-1', hospitalId: 'hosp-1' },
      select: expect.any(Object),
    });
    expect(result.id).toBe('user-1');
    expect(result.permissions).toEqual(['opd:read', 'patients:read']);
    expect(result).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(result)).not.toMatch(/refreshToken|passwordHash/i);
  });

  it('always scopes lookup to actor.sub regardless of external input', async () => {
    const findFirst = jest.fn().mockResolvedValue(profileRow);
    const prisma = {
      user: { findFirst },
      rolePermission: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new UsersService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    await service.getAuthenticatedProfile(actor);

    expect(findFirst.mock.calls[0][0].where.id).toBe(actor.sub);
  });
});