import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { WorkSchedulesService } from './work-schedules.service';

describe('Work schedules (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const service = new WorkSchedulesService(prisma as never, new AuditService(prisma as never));

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let staffUserId: string;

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
      data: { name: `WS ${runId}`, code: `WS-${runId}` },
    });
    hospitalId = hospital.id;
    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `WS-O ${runId}`, code: `WS-O-${runId}` },
      })
    ).id;

    hospitalUser.hospitalId = hospitalId;
    branchAUser.hospitalId = hospitalId;

    branchAId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'A', code: `WSA-${runId}` },
      })
    ).id;
    branchBId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'B', code: `WSB-${runId}` },
      })
    ).id;
    branchAUser.branchId = branchAId;

    const roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;
    staffUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          roleId,
          name: 'Scheduler',
          email: `ws-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;
    hospitalUser.sub = staffUserId;
    branchAUser.sub = staffUserId;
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
      await prisma.hospital.updateMany({
        where: { id: { in: [hospitalId, otherHospitalId] } },
        data: { defaultWorkScheduleId: null },
      });
      await prisma.branch.updateMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
        data: { workScheduleId: null },
      });
      await prisma.workSchedule.deleteMany({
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

  itDb('creates, lists, updates, assigns, and deletes schedules', async () => {
    let scheduleId: string | undefined;
    try {
      const created = await service.create(hospitalUser, {
        workStartTime: '09:00',
        workEndTime: '17:00',
        timezone: 'Asia/Kolkata',
      });
      scheduleId = created.id;
      expect(created.hospitalId).toBe(hospitalId);

      await expect(
        service.create(hospitalUser, {
          workStartTime: '10:00',
          workEndTime: '10:00',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      const list = await service.findAll(hospitalUser);
      expect(list.some((s) => s.id === scheduleId)).toBe(true);

      const updated = await service.update(hospitalUser, scheduleId, {
        workEndTime: '18:00',
      });
      expect(updated.workEndTime).toBe('18:00');

      await service.setHospitalDefault(hospitalUser, scheduleId);
      await service.assignBranch(hospitalUser, scheduleId, branchAId);

      const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId } });
      const branch = await prisma.branch.findUnique({ where: { id: branchAId } });
      expect(hospital!.defaultWorkScheduleId).toBe(scheduleId);
      expect(branch!.workScheduleId).toBe(scheduleId);

      await service.remove(hospitalUser, scheduleId);
      scheduleId = undefined;

      const hospitalAfter = await prisma.hospital.findUnique({ where: { id: hospitalId } });
      const branchAfter = await prisma.branch.findUnique({ where: { id: branchAId } });
      expect(hospitalAfter!.defaultWorkScheduleId).toBeNull();
      expect(branchAfter!.workScheduleId).toBeNull();
    } finally {
      if (scheduleId) {
        await prisma.workSchedule.delete({ where: { id: scheduleId } }).catch(() => undefined);
      }
    }
  });

  itDb('enforces hospital and branch isolation', async () => {
    const schedule = await service.create(hospitalUser, {
      workStartTime: '08:00',
      workEndTime: '16:00',
    });
    try {
      await expect(
        service.findOne({ ...hospitalUser, hospitalId: otherHospitalId }, schedule.id),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        service.assignBranch(branchAUser, schedule.id, branchBId),
      ).rejects.toBeInstanceOf(ForbiddenException);
    } finally {
      await prisma.workSchedule.delete({ where: { id: schedule.id } });
    }
  });
});