import { ForbiddenException } from '@nestjs/common';
import { UsersService } from './users.service';
import { RbacAuthenticatedUser } from '../roles/role.constants';

describe('Staff account delegation boundaries', () => {
  const actor = {
    sub: 'operator', hospitalId: 'hospital', roleId: 'operator-role', branchId: 'branch-a',
  } as RbacAuthenticatedUser;

  it('rejects creating an account with permissions the operator does not hold', async () => {
    const prisma = {
      role: { findFirst: jest.fn().mockResolvedValue({ id: 'admin-role' }) },
      rolePermission: { findMany: jest.fn().mockImplementation(({ where }) => Promise.resolve(
        (where.roleId === actor.roleId ? ['users:manage'] : ['users:manage', 'roles:manage'])
          .map(name => ({ permission: { name } })),
      )) },
      user: { create: jest.fn() },
    };
    const service = new UsersService(prisma as never, {} as never, {} as never);
    await expect(service.create(actor, {
      roleId: 'admin-role', name: 'New administrator', password: 'test-password-only',
    })).rejects.toThrow(ForbiddenException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('rejects changing the role of an account in another branch', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ branchId: 'branch-b' }) } };
    const service = new UsersService(prisma as never, {} as never, {} as never);
    await expect(service.assignRole(actor, 'other-user', { roleId: 'new-role' }))
      .rejects.toThrow(ForbiddenException);
  });

  it('rejects widening an account from branch scope to hospital-wide scope', async () => {
    const prisma = { user: { findFirst: jest.fn().mockResolvedValue({ branchId: actor.branchId }) } };
    const service = new UsersService(prisma as never, {} as never, {} as never);
    await expect(service.assignBranch(actor, 'branch-user', { branchId: null }))
      .rejects.toThrow(ForbiddenException);
  });
});
