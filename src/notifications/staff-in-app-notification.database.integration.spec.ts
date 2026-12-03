import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { StaffInAppNotificationService } from './staff-in-app-notification.service';

describe('Staff in-app notifications (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const service = new StaffInAppNotificationService(prisma as never);

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let userAId: string;
  let userBId: string;

  const userA = () => ({
    sub: userAId,
    hospitalId,
    branchId: branchAId,
  });

  const userB = () => ({
    sub: userBId,
    hospitalId,
    branchId: branchBId,
  });

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    const hospital = await prisma.hospital.create({
      data: { name: `InApp ${runId}`, code: `IAP-${runId}` },
    });
    hospitalId = hospital.id;
    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `InApp O ${runId}`, code: `IAP-O-${runId}` },
      })
    ).id;

    branchAId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'A', code: `IA-A-${runId}` },
      })
    ).id;
    branchBId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'B', code: `IA-B-${runId}` },
      })
    ).id;

    const roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;
    const roleBId = (
      await prisma.role.create({ data: { hospitalId: otherHospitalId, name: `RO-${runId}` } })
    ).id;

    userAId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchAId,
          roleId,
          name: 'Staff A',
          email: `inapp-a-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;
    userBId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchBId,
          roleId,
          name: 'Staff B',
          email: `inapp-b-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    await prisma.user.create({
      data: {
        hospitalId: otherHospitalId,
        roleId: roleBId,
        name: 'Other',
        email: `inapp-o-${runId}@test.com`,
        passwordHash: 'hash',
      },
    });
  });

  afterAll(async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }
    try {
      await prisma.staffInAppNotification.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.user.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.role.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.branch.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.hospital.deleteMany({
        where: { id: { in: [hospitalId, otherHospitalId] } },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  const itDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  };

  itDb('creates multiple notifications, paginates, and tracks unread count', async () => {
    const createdIds: string[] = [];
    try {
      for (let i = 0; i < 3; i++) {
        const row = await service.createFromDispatch({
          hospitalId,
          branchId: branchAId,
          userId: userAId,
          category: 'test',
          title: `Title ${i}`,
          body: `Body ${i}`,
        });
        createdIds.push(row.id);
      }

      const page1 = await service.listForUser(userA(), { page: 1, limit: 2 });
      expect(page1.meta.total).toBeGreaterThanOrEqual(3);
      expect(page1.data).toHaveLength(2);
      expect(page1.meta.totalPages).toBeGreaterThanOrEqual(2);

      const unread = await service.unreadCount(userA());
      expect(unread.unreadCount).toBeGreaterThanOrEqual(3);

      const unreadOnly = await service.listForUser(userA(), { unreadOnly: true });
      expect(unreadOnly.data.every((r) => r.readAt === null)).toBe(true);
    } finally {
      if (createdIds.length > 0) {
        await prisma.staffInAppNotification.deleteMany({ where: { id: { in: createdIds } } });
      }
    }
  });

  itDb('marks one read idempotently and mark-all-read updates counts', async () => {
    const a = await service.createFromDispatch({
      hospitalId,
      branchId: branchAId,
      userId: userAId,
      category: 'read-test',
      title: 'Read me',
      body: 'Body',
    });
    const b = await service.createFromDispatch({
      hospitalId,
      branchId: branchAId,
      userId: userAId,
      category: 'read-test',
      title: 'Also',
      body: 'Body',
    });

    try {
      const marked = await service.markRead(userA(), a.id);
      expect(marked.readAt).not.toBeNull();

      const again = await service.markRead(userA(), a.id);
      expect(again.readAt!.getTime()).toBe(marked.readAt!.getTime());

      const bulk = await service.markAllRead(userA());
      expect(bulk.updated).toBeGreaterThanOrEqual(1);

      const afterUnread = await service.unreadCount(userA());
      expect(afterUnread.unreadCount).toBe(0);
    } finally {
      await prisma.staffInAppNotification.deleteMany({
        where: { id: { in: [a.id, b.id] } },
      });
    }
  });

  itDb('enforces user, hospital, and branch isolation', async () => {
    const branchBRow = await service.createFromDispatch({
      hospitalId,
      branchId: branchBId,
      userId: userBId,
      category: 'iso',
      title: 'Branch B only',
      body: 'Secret',
    });

    try {
      await expect(service.markRead(userA(), branchBRow.id)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      const listA = await service.listForUser(userA(), {});
      expect(listA.data.some((r) => r.id === branchBRow.id)).toBe(false);

      const listB = await service.listForUser(userB(), {});
      expect(listB.data.some((r) => r.id === branchBRow.id)).toBe(true);

      const onBranchA = await service.createFromDispatch({
        hospitalId,
        branchId: branchAId,
        userId: userBId,
        category: 'iso',
        title: 'B on A',
        body: 'Cross branch staff',
      });
      try {
        const listWideB = await service.listForUser(
          { sub: userBId, hospitalId, branchId: null },
          {},
        );
        expect(listWideB.data.some((r) => r.id === branchBRow.id)).toBe(true);
        expect(listWideB.data.some((r) => r.id === onBranchA.id)).toBe(true);
      } finally {
        await prisma.staffInAppNotification.delete({ where: { id: onBranchA.id } });
      }

      await expect(service.markRead(userB(), branchBRow.id)).resolves.toBeDefined();

      const otherHospitalRow = await service.createFromDispatch({
        hospitalId: otherHospitalId,
        userId: (
          await prisma.user.findFirstOrThrow({ where: { hospitalId: otherHospitalId } })
        ).id,
        category: 'other',
        title: 'Other H',
        body: 'X',
      });

      try {
        await expect(
          service.markRead(
            { sub: userAId, hospitalId: otherHospitalId, branchId: null },
            otherHospitalRow.id,
          ),
        ).rejects.toBeInstanceOf(NotFoundException);
      } finally {
        await prisma.staffInAppNotification.delete({ where: { id: otherHospitalRow.id } });
      }
    } finally {
      await prisma.staffInAppNotification.delete({ where: { id: branchBRow.id } });
    }
  });

  itDb('rejects mark-read when branch-scoped user targets another branch row', async () => {
    const row = await service.createFromDispatch({
      hospitalId,
      branchId: branchBId,
      userId: userAId,
      category: 'cross',
      title: 'Misassigned',
      body: 'Same user, other branch',
    });

    try {
      await expect(service.markRead(userA(), row.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    } finally {
      await prisma.staffInAppNotification.delete({ where: { id: row.id } });
    }
  });
});