import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthSessionService } from '../auth/auth-session.service';
import { hashStaffPassword } from '../auth/staff-password.util';
import { AuditService } from '../audit/audit.service';
import {
  applyBranchScope,
  assertBranchAccess,
  resolveCreateBranchId,
} from '../common/auth/branch-scope.util';
import { PrismaService } from '../common/prisma/prisma.service';
import { USER_BRANCH_ASSIGNED } from '../hospitals/tenant-audit.actions';
import { USER_ROLE_ASSIGNED } from '../roles/role-audit.actions';
import { RbacAuthenticatedUser } from '../roles/role.constants';
import { ChangeOwnPasswordDto } from './dto/change-own-password.dto';
import { AssignUserBranchDto } from './dto/assign-user-branch.dto';
import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UserQueryDto } from './dto/user-query.dto';
import {
  USER_CREATED,
  USER_LIST_READ,
  USER_PASSWORD_CHANGED,
  USER_STATUS_CHANGED,
  USER_UPDATED,
} from './user-audit.actions';
import { STAFF_PROFILE_SELECT, StaffProfileRow } from './user-profile.select';
import { UserListResponse } from './user-list.types';
import { StaffSelfProfile } from './staff-self-profile.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly authSessionService: AuthSessionService,
  ) {}

  async findAll(
    actor: RbacAuthenticatedUser,
    query: UserQueryDto = {},
  ): Promise<UserListResponse> {
    if (actor.branchId == null && query.branchId) {
      await this.validateBranch(actor, query.branchId);
    }

    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;

    const where = applyBranchScope(
      actor,
      this.buildListWhere(actor.hospitalId, query),
    );

    const [total, data] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: STAFF_PROFILE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const response: UserListResponse = {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 0,
      },
    };

    await this.auditService.log({
      action: USER_LIST_READ,
      entity: 'User',
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? query.branchId ?? undefined,
      userId: actor.sub,
      metadata: {
        page,
        limit,
        resultCount: data.length,
        total,
      },
    });

    return response;
  }

  async findOne(
    actor: RbacAuthenticatedUser,
    userId: string,
  ): Promise<StaffProfileRow> {
    return this.findOwnedUserProfile(actor, userId);
  }

  async changeAuthenticatedPassword(
    actor: RbacAuthenticatedUser,
    dto: ChangeOwnPasswordDto,
  ): Promise<{ success: true }> {
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'New password must differ from the current password',
      );
    }

    const user = await this.prisma.user.findFirst({
      where: { id: actor.sub, hospitalId: actor.hospitalId },
      select: {
        id: true,
        passwordHash: true,
        status: true,
        branchId: true,
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const currentMatches = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!currentMatches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await hashStaffPassword(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      await this.authSessionService.revokeAllActiveSessionsForUser(
        user.id,
        'password_changed',
        tx,
      );
    });

    await this.auditService.log({
      action: USER_PASSWORD_CHANGED,
      entity: 'User',
      entityId: user.id,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? user.branchId ?? undefined,
      userId: actor.sub,
      metadata: {},
    });

    return { success: true };
  }

  async getAuthenticatedProfile(
    actor: RbacAuthenticatedUser,
  ): Promise<StaffSelfProfile> {
    const profile = await this.findOwnedUserProfile(actor, actor.sub);
    const permissionNames = [
      ...(await this.loadRolePermissionNames(actor.roleId)),
    ].sort((a, b) => a.localeCompare(b));
    return {
      ...profile,
      permissions: permissionNames,
    };
  }

  async create(
    actor: RbacAuthenticatedUser,
    dto: CreateUserDto,
  ): Promise<StaffProfileRow> {
    const role = await this.prisma.role.findFirst({
      where: { id: dto.roleId, hospitalId: actor.hospitalId },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    const branchId = resolveCreateBranchId(actor, dto.branchId) ?? null;
    if (branchId) {
      await this.validateActiveBranch(actor.hospitalId, branchId);
    }

    if (dto.email) {
      const existing = await this.prisma.user.findFirst({
        where: {
          hospitalId: actor.hospitalId,
          email: dto.email,
        },
      });
      if (existing) {
        throw new ConflictException('Email already registered');
      }
    }

    const passwordHash = await hashStaffPassword(dto.password);

    const user = await this.prisma.user.create({
      data: {
        hospitalId: actor.hospitalId,
        branchId,
        roleId: dto.roleId,
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        passwordHash,
      },
      select: STAFF_PROFILE_SELECT,
    });

    await this.auditService.log({
      action: USER_CREATED,
      entity: 'User',
      entityId: user.id,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? branchId ?? undefined,
      userId: actor.sub,
      metadata: {
        roleId: dto.roleId,
        branchId,
      },
    });

    return user;
  }

  async update(
    actor: RbacAuthenticatedUser,
    userId: string,
    dto: UpdateUserDto,
  ): Promise<StaffProfileRow> {
    const target = await this.findOwnedUserRecord(actor, userId);

    if (
      dto.name === undefined &&
      dto.email === undefined &&
      dto.phone === undefined
    ) {
      return this.toProfileRow(target);
    }

    if (dto.email !== undefined && dto.email !== target.email) {
      if (dto.email) {
        const existing = await this.prisma.user.findFirst({
          where: {
            hospitalId: actor.hospitalId,
            email: dto.email,
            id: { not: target.id },
          },
        });
        if (existing) {
          throw new ConflictException('Email already registered');
        }
      }
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.name !== undefined) {
      data.name = dto.name;
    }
    if (dto.email !== undefined) {
      data.email = dto.email;
    }
    if (dto.phone !== undefined) {
      data.phone = dto.phone;
    }

    const updated = await this.prisma.user.update({
      where: { id: target.id },
      data,
      select: STAFF_PROFILE_SELECT,
    });

    await this.auditService.log({
      action: USER_UPDATED,
      entity: 'User',
      entityId: target.id,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? target.branchId ?? undefined,
      userId: actor.sub,
      metadata: {
        fields: Object.keys(data),
      },
    });

    return updated;
  }

  async updateStatus(
    actor: RbacAuthenticatedUser,
    userId: string,
    dto: UpdateUserStatusDto,
  ): Promise<StaffProfileRow> {
    const target = await this.findOwnedUserRecord(actor, userId);

    if (target.status === dto.status) {
      return this.toProfileRow(target);
    }

    if (dto.status === UserStatus.INACTIVE) {
      await this.assertHospitalRetainsRbacOperatorAfterDeactivation(
        actor.hospitalId,
        target.id,
        target.roleId,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: target.id },
        data: { status: dto.status },
        select: STAFF_PROFILE_SELECT,
      });

      if (dto.status === UserStatus.INACTIVE) {
        await this.authSessionService.revokeAllActiveSessionsForUser(
          target.id,
          'user_inactive',
          tx,
        );
      }

      return row;
    });

    await this.auditService.log({
      action: USER_STATUS_CHANGED,
      entity: 'User',
      entityId: target.id,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? target.branchId ?? undefined,
      userId: actor.sub,
      metadata: {
        previousStatus: target.status,
        newStatus: dto.status,
      },
    });

    return updated;
  }

  async assignRole(
    actor: RbacAuthenticatedUser,
    userId: string,
    dto: AssignUserRoleDto,
  ) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: userId, hospitalId: actor.hospitalId },
      include: { role: true },
    });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const newRole = await this.prisma.role.findFirst({
      where: { id: dto.roleId, hospitalId: actor.hospitalId },
    });

    if (!newRole) {
      throw new NotFoundException('Role not found');
    }

    if (targetUser.roleId === newRole.id) {
      return {
        id: targetUser.id,
        roleId: targetUser.roleId,
        roleName: newRole.name,
      };
    }

    await this.assertActorCanAssignRole(actor, newRole.id);

    await this.assertHospitalRetainsRbacOperatorAfterUserRoleChange(
      actor.hospitalId,
      targetUser.id,
      targetUser.roleId,
      newRole.id,
    );

    const previousRoleId = targetUser.roleId;

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { roleId: newRole.id },
      });
      await this.authSessionService.revokeAllActiveSessionsForUser(
        targetUser.id,
        'user_role_changed',
        tx,
      );
    });

    await this.auditService.log({
      action: USER_ROLE_ASSIGNED,
      entity: 'User',
      entityId: targetUser.id,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? undefined,
      userId: actor.sub,
      metadata: {
        previousRoleId,
        newRoleId: newRole.id,
        newRoleName: newRole.name,
      },
    });

    return {
      id: targetUser.id,
      roleId: newRole.id,
      roleName: newRole.name,
    };
  }

  async assignBranch(
    actor: RbacAuthenticatedUser,
    userId: string,
    dto: AssignUserBranchDto,
  ) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: userId, hospitalId: actor.hospitalId },
    });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const actorBranchId = actor.branchId ?? null;
    const nextBranchId =
      dto.branchId === undefined ? targetUser.branchId : dto.branchId;

    if (actorBranchId !== null) {
      if (targetUser.branchId !== actorBranchId) {
        throw new ForbiddenException(
          'Cannot change branch assignment for users outside your branch',
        );
      }
      if (nextBranchId !== null && nextBranchId !== actorBranchId) {
        throw new ForbiddenException(
          'Branch-scoped administrators can only assign their own branch',
        );
      }
    }

    if (nextBranchId === targetUser.branchId) {
      return {
        id: targetUser.id,
        branchId: targetUser.branchId,
      };
    }

    if (nextBranchId) {
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: nextBranchId,
          hospitalId: actor.hospitalId,
        },
      });

      if (!branch) {
        throw new NotFoundException('Branch not found');
      }

      if (!branch.isActive) {
        throw new BadRequestException('Cannot assign an inactive branch');
      }
    }

    const previousBranchId = targetUser.branchId;

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { branchId: nextBranchId },
      });
      await this.authSessionService.revokeAllActiveSessionsForUser(
        targetUser.id,
        'user_branch_changed',
        tx,
      );
    });

    await this.auditService.log({
      action: USER_BRANCH_ASSIGNED,
      entity: 'User',
      entityId: targetUser.id,
      hospitalId: actor.hospitalId,
      branchId: actor.branchId ?? undefined,
      userId: actor.sub,
      metadata: {
        previousBranchId,
        newBranchId: nextBranchId,
      },
    });

    return {
      id: targetUser.id,
      branchId: nextBranchId,
    };
  }

  private buildListWhere(
    hospitalId: string,
    query: UserQueryDto,
  ): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      hospitalId,
      ...(query.status !== undefined && { status: query.status }),
      ...(query.branchId !== undefined && { branchId: query.branchId }),
    };

    const search = query.search?.trim();
    if (search) {
      where.AND = [
        {
          OR: [
            {
              name: { contains: search, mode: 'insensitive' },
            },
            {
              email: { contains: search, mode: 'insensitive' },
            },
          ],
        },
      ];
    }

    return where;
  }

  private async validateBranch(
    actor: RbacAuthenticatedUser,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, hospitalId: actor.hospitalId },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found');
    }
  }

  private async validateActiveBranch(
    hospitalId: string,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, hospitalId },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found');
    }
    if (!branch.isActive) {
      throw new BadRequestException('Cannot assign an inactive branch');
    }
  }

  private async findOwnedUserProfile(
    actor: RbacAuthenticatedUser,
    userId: string,
  ): Promise<StaffProfileRow> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, hospitalId: actor.hospitalId },
      select: STAFF_PROFILE_SELECT,
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    assertBranchAccess(actor, user.branchId);
    return user;
  }

  private async findOwnedUserRecord(
    actor: RbacAuthenticatedUser,
    userId: string,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, hospitalId: actor.hospitalId },
      include: { role: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    assertBranchAccess(actor, user.branchId);
    return user;
  }

  private toProfileRow(
    user: Prisma.UserGetPayload<{ include: { role: true } }>,
  ): StaffProfileRow {
    return {
      id: user.id,
      hospitalId: user.hospitalId,
      branchId: user.branchId,
      roleId: user.roleId,
      name: user.name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      role: { name: user.role.name },
    };
  }

  private async roleHasPermission(roleId: string, permissionName: string) {
    const link = await this.prisma.rolePermission.findFirst({
      where: {
        roleId,
        permission: { name: permissionName },
      },
    });
    return link != null;
  }

  private async loadRolePermissionNames(roleId: string): Promise<Set<string>> {
    const rows = await this.prisma.rolePermission.findMany({
      where: { roleId },
      include: { permission: { select: { name: true } } },
    });
    return new Set(rows.map((row) => row.permission.name));
  }

  /**
   * Assigning actors may only grant roles whose permission set is a subset of their own.
   */
  private async assertActorCanAssignRole(
    actor: RbacAuthenticatedUser,
    targetRoleId: string,
  ): Promise<void> {
    const [actorPermissions, targetPermissions] = await Promise.all([
      this.loadRolePermissionNames(actor.roleId),
      this.loadRolePermissionNames(targetRoleId),
    ]);

    const missingForActor = [...targetPermissions].filter(
      (name) => !actorPermissions.has(name),
    );

    if (missingForActor.length > 0) {
      throw new ForbiddenException(
        'Cannot assign a role that includes permissions you do not hold',
      );
    }
  }

  private async assertHospitalRetainsRbacOperatorAfterDeactivation(
    hospitalId: string,
    targetUserId: string,
    targetRoleId: string,
  ) {
    const hasManage = await this.roleHasPermission(targetRoleId, 'roles:manage');
    if (!hasManage) {
      return;
    }

    const manageRoleIds = (
      await this.prisma.rolePermission.findMany({
        where: {
          permission: { name: 'roles:manage' },
          role: { hospitalId },
        },
        select: { roleId: true },
      })
    ).map((row) => row.roleId);

    const remainingOperators = await this.prisma.user.count({
      where: {
        hospitalId,
        status: UserStatus.ACTIVE,
        id: { not: targetUserId },
        roleId: { in: manageRoleIds },
      },
    });

    if (remainingOperators === 0) {
      throw new ConflictException(
        'Cannot deactivate the last active RBAC administrator',
      );
    }
  }

  private async assertHospitalRetainsRbacOperatorAfterUserRoleChange(
    hospitalId: string,
    targetUserId: string,
    previousRoleId: string,
    newRoleId: string,
  ) {
    const previousHadManage = await this.roleHasPermission(
      previousRoleId,
      'roles:manage',
    );
    const newHasManage = await this.roleHasPermission(newRoleId, 'roles:manage');

    if (previousHadManage && !newHasManage) {
      const manageRoleIds = (
        await this.prisma.rolePermission.findMany({
          where: {
            permission: { name: 'roles:manage' },
            role: { hospitalId },
          },
          select: { roleId: true },
        })
      ).map((row) => row.roleId);

      const remainingOperators = await this.prisma.user.count({
        where: {
          hospitalId,
          status: 'ACTIVE',
          id: { not: targetUserId },
          roleId: { in: manageRoleIds },
        },
      });

      if (remainingOperators === 0) {
        throw new ConflictException(
          'Cannot reassign the last active RBAC administrator',
        );
      }
    }
  }
}