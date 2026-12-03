import { UnauthorizedException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { PATIENT_PRINCIPAL_TYPE } from '../portal/portal.types';
import { StaffJwtPayload, StaffJwtUser } from './staff-jwt-payload.util';

export async function loadStaffJwtUserFromDatabase(
  prisma: PrismaService,
  payload: StaffJwtPayload,
): Promise<StaffJwtUser> {
  if (payload.principalType === PATIENT_PRINCIPAL_TYPE) {
    throw new UnauthorizedException();
  }

  if (!payload.sub) {
    throw new UnauthorizedException();
  }

  if (!payload.sid?.trim()) {
    throw new UnauthorizedException();
  }

  if (!payload.hospitalId) {
    throw new UnauthorizedException();
  }

  const session = await prisma.authSession.findUnique({
    where: { id: payload.sid },
    select: {
      id: true,
      userId: true,
      hospitalId: true,
      revokedAt: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          status: true,
          hospitalId: true,
          branchId: true,
          roleId: true,
          role: {
            select: {
              name: true,
              hospitalId: true,
            },
          },
        },
      },
    },
  });

  if (!session) {
    throw new UnauthorizedException();
  }

  if (session.userId !== payload.sub) {
    throw new UnauthorizedException();
  }

  if (session.revokedAt) {
    throw new UnauthorizedException();
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedException();
  }

  if (session.hospitalId !== payload.hospitalId) {
    throw new UnauthorizedException();
  }

  const user = session.user;

  if (!user?.roleId || !user.role) {
    throw new UnauthorizedException();
  }

  if (user.role.hospitalId !== user.hospitalId) {
    throw new UnauthorizedException();
  }

  if (user.status !== UserStatus.ACTIVE) {
    throw new UnauthorizedException();
  }

  if (payload.hospitalId !== user.hospitalId) {
    throw new UnauthorizedException();
  }

  if (session.hospitalId !== user.hospitalId) {
    throw new UnauthorizedException();
  }

  return {
    sub: user.id,
    hospitalId: user.hospitalId,
    branchId: user.branchId,
    roleId: user.roleId,
    role: user.role.name,
  };
}