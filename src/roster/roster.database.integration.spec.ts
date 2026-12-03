import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { RosterService } from './roster.service';

describe('Staff roster (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const service = new RosterService(prisma as never, new AuditService(prisma as never));

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let staffUserId: string;
  let staffBUserId: string;
  let adminUserId: string;

  const hospitalUser = { sub: '', hospitalId: '', branchId: null as string | null };
  const branchAUser = { sub: '', hospitalId: '', branchId: '' };

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    const hospital = await prisma.hospital.create({
      data: { name: `Roster ${runId}`, code: `RST-${runId}` },
    });
    hospitalId = hospital.id;
    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `Roster O ${runId}`, code: `RST-O-${runId}` },
      })
    ).id;

    hospitalUser.hospitalId = hospitalId;
    branchAUser.hospitalId = hospitalId;

    branchAId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'A', code: `RSA-${runId}` },
      })
    ).id;
    branchBId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'B', code: `RSB-${runId}` },
      })
    ).id;
    branchAUser.branchId = branchAId;

    const roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;

    adminUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          roleId,
          name: 'Roster Admin',
          email: `rst-admin-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    staffUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchAId,
          roleId,
          name: 'Staff A',
          email: `rst-a-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    staffBUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchBId,
          roleId,
          name: 'Staff B',
          email: `rst-b-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    hospitalUser.sub = adminUserId;
    branchAUser.sub = adminUserId;
  });

  afterAll(async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }
    try {
      await prisma.auditLog.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.rosterEntry.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.user.deleteMany({ where: { hospitalId: { in: [hospitalId, otherHospitalId] } } });
      await prisma.role.deleteMany({ where: { hospitalId: { in: [hospitalId, otherHospitalId] } } });
      await prisma.branch.deleteMany({ where: { hospitalId: { in: [hospitalId, otherHospitalId] } } });
      await prisma.hospital.deleteMany({ where: { id: { in: [hospitalId, otherHospitalId] } } });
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

  const rosterDate = '2030-04-15T00:00:00.000Z';

  itDb('creates, lists, updates, and deletes roster entries', async () => {
    let entryId: string | undefined;
    try {
      const created = await service.create(hospitalUser, {
        userId: staffUserId,
        branchId: branchAId,
        date: rosterDate,
        shiftStartTime: '08:00',
        shiftEndTime: '16:00',
        notes: 'Day shift',
      });
      entryId = created.id;
      expect(created.hospitalId).toBe(hospitalId);
      expect(created.userId).toBe(staffUserId);

      const list = await service.findAll(hospitalUser, {
        userId: staffUserId,
        fromDate: '2030-04-01',
        toDate: '2030-04-30',
      });
      expect(list.some((e) => e.id === entryId)).toBe(true);

      await expect(
        service.create(hospitalUser, {
          userId: staffUserId,
          branchId: branchAId,
          date: rosterDate,
          shiftStartTime: '09:00',
          shiftEndTime: '17:00',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      const updated = await service.update(hospitalUser, entryId, {
        notes: 'Updated shift',
      });
      expect(updated.notes).toBe('Updated shift');

      await service.remove(hospitalUser, entryId);
      entryId = undefined;
    } finally {
      if (entryId) {
        await prisma.rosterEntry.delete({ where: { id: entryId } }).catch(() => undefined);
      }
    }
  });

  itDb('enforces branch and hospital isolation', async () => {
    const entry = await service.create(hospitalUser, {
      userId: staffBUserId,
      branchId: branchBId,
      date: '2030-04-16T00:00:00.000Z',
      shiftStartTime: '10:00',
      shiftEndTime: '18:00',
    });
    try {
      await expect(service.findOne(branchAUser, entry.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      await expect(
        service.findOne({ ...hospitalUser, hospitalId: otherHospitalId }, entry.id),
      ).rejects.toBeInstanceOf(NotFoundException);

      const scoped = await service.findAll(branchAUser, {});
      expect(scoped.every((row) => row.branchId === branchAId)).toBe(true);
    } finally {
      await prisma.rosterEntry.delete({ where: { id: entry.id } });
    }
  });

  itDb('rejects concurrent duplicate assignments for same user and date', async () => {
    const date = '2030-04-17T00:00:00.000Z';
    const attempts = await Promise.allSettled([
      service.create(hospitalUser, {
        userId: staffUserId,
        branchId: branchAId,
        date,
        shiftStartTime: '08:00',
        shiftEndTime: '12:00',
      }),
      service.create(hospitalUser, {
        userId: staffUserId,
        branchId: branchAId,
        date,
        shiftStartTime: '13:00',
        shiftEndTime: '17:00',
      }),
    ]);

    const fulfilled = attempts.filter((a) => a.status === 'fulfilled');
    const rejected = attempts.filter((a) => a.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );

    const entryId = (fulfilled[0] as PromiseFulfilledResult<{ id: string }>).value.id;
    await prisma.rosterEntry.delete({ where: { id: entryId } });
  });
});