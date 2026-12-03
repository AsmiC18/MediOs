import { Prisma } from '@prisma/client';

export const STAFF_PROFILE_SELECT = {
  id: true,
  hospitalId: true,
  branchId: true,
  roleId: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  role: {
    select: {
      name: true,
    },
  },
} satisfies Prisma.UserSelect;

export type StaffProfileRow = Prisma.UserGetPayload<{
  select: typeof STAFF_PROFILE_SELECT;
}>;