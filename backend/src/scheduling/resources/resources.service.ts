import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Resource, ResourceStatus, ResourceType } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import {
  applyBranchScope,
  assertBranchAccess,
  resolveCreateBranchId,
  resolveUpdateBranchId,
} from '../../common/auth/branch-scope.util';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateResourceDto } from './dto/create-resource.dto';
import { UpdateResourceDto } from './dto/update-resource.dto';
import { LinkResourceStaffDto } from './dto/link-resource-staff.dto';
import { assertDoctorResourceUserLink } from './resource-user-link.util';

type AuthenticatedUser = {
  sub: string;
  hospitalId: string;
  branchId?: string | null;
};

type ResourceFilters = {
  type?: ResourceType;
  status?: ResourceStatus;
  branchId?: string;
};

@Injectable()
export class ResourcesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async validateBranch(
    user: AuthenticatedUser,
    branchId: string,
  ): Promise<void> {
    const branch = await this.prisma.branch.findUnique({
      where: {
        id: branchId,
      },
    });

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    if (branch.hospitalId !== user.hospitalId) {
      throw new ForbiddenException(
        'Branch does not belong to your hospital',
      );
    }

    if (!branch.isActive) {
      throw new ForbiddenException('Branch is not active');
    }
  }

  private async findOwnedResource(user: AuthenticatedUser, resourceId: string) {
    const resource = await this.prisma.resource.findUnique({
      where: {
        id: resourceId,
      },
    });

    if (!resource || resource.hospitalId !== user.hospitalId) {
      throw new NotFoundException('Resource not found');
    }

    assertBranchAccess(user, resource.branchId);

    return resource;
  }

  private async validateStaffLink(actor: AuthenticatedUser, resource: Resource, userId: string) {
    const staff = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!staff) throw new NotFoundException('User not found');
    assertDoctorResourceUserLink({ resource, user: staff, hospitalId: actor.hospitalId });
    assertBranchAccess(actor, staff.branchId);
    if (staff.status !== 'ACTIVE') throw new BadRequestException('Only active staff can be linked');
    if (staff.branchId && !resource.branchId) {
      throw new BadRequestException('Use a doctor resource in the staff member\'s assigned branch');
    }
  }

  async linkStaff(actor: AuthenticatedUser, resourceId: string, dto: LinkResourceStaffDto) {
    const resource = await this.findOwnedResource(actor, resourceId);
    if (resource.type !== ResourceType.DOCTOR) throw new BadRequestException('Only doctor resources can be linked to staff');
    if (dto.userId === resource.userId) return resource;
    if (dto.userId) {
      if (resource.status !== ResourceStatus.ACTIVE) throw new BadRequestException('Activate the resource before linking staff');
      await this.validateStaffLink(actor, resource, dto.userId);
    }
    let updated: Resource;
    try {
      updated = await this.prisma.resource.update({ where: { id: resourceId }, data: { userId: dto.userId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This staff member is already linked to another doctor resource');
      }
      throw error;
    }
    await this.auditService.log({ action: 'RESOURCE_STAFF_LINK_CHANGED', entity: 'Resource', entityId: resource.id,
      hospitalId: actor.hospitalId, branchId: resource.branchId, userId: actor.sub,
      metadata: { previousUserId: resource.userId, userId: dto.userId } });
    return updated;
  }

  async create(user: AuthenticatedUser, dto: CreateResourceDto) {
    const branchId = resolveCreateBranchId(user, dto.branchId);

    if (branchId) {
      await this.validateBranch(user, branchId);
    }

    const resource = await this.prisma.resource.create({
      data: {
        hospitalId: user.hospitalId,
        branchId,
        type: dto.type,
        name: dto.name,
        description: dto.description,
      },
    });

    await this.auditService.log({
      action: 'RESOURCE_CREATED',
      entity: 'Resource',
      entityId: resource.id,
      hospitalId: user.hospitalId,
      branchId: resource.branchId,
      userId: user.sub,
    });

    return resource;
  }

  async findAll(user: AuthenticatedUser, filters: ResourceFilters = {}) {
    const where = applyBranchScope(user, {
      hospitalId: user.hospitalId,
      ...(filters.type !== undefined && { type: filters.type }),
      ...(filters.status !== undefined && { status: filters.status }),
      ...(filters.branchId !== undefined && { branchId: filters.branchId }),
    });

    return this.prisma.resource.findMany({
      where,
      include: { user: { select: { id: true, name: true } } },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(user: AuthenticatedUser, resourceId: string) {
    return this.findOwnedResource(user, resourceId);
  }

  async update(
    user: AuthenticatedUser,
    resourceId: string,
    dto: UpdateResourceDto,
  ) {
    const existing = await this.findOwnedResource(user, resourceId);

    const branchId = resolveUpdateBranchId(user, dto.branchId);
    if (branchId) {
      await this.validateBranch(user, branchId);
    }

    if (existing.userId && branchId !== undefined) {
      await this.validateStaffLink(user, { ...existing, branchId }, existing.userId);
    }

    const resource = await this.prisma.resource.update({
      where: {
        id: resourceId,
      },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(branchId !== undefined && { branchId }),
      },
    });

    await this.auditService.log({
      action: 'RESOURCE_UPDATED',
      entity: 'Resource',
      entityId: resource.id,
      hospitalId: user.hospitalId,
      branchId: resource.branchId,
      userId: user.sub,
    });

    return resource;
  }

  async deactivate(user: AuthenticatedUser, resourceId: string) {
    await this.findOwnedResource(user, resourceId);

    const resource = await this.prisma.resource.update({
      where: {
        id: resourceId,
      },
      data: {
        status: ResourceStatus.INACTIVE,
      },
    });

    await this.auditService.log({
      action: 'RESOURCE_DEACTIVATED',
      entity: 'Resource',
      entityId: resource.id,
      hospitalId: user.hospitalId,
      branchId: resource.branchId,
      userId: user.sub,
    });

    return resource;
  }
}
