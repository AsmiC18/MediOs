import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  BedStatus,
  BedType,
  IpdDailyChartEntryType,
  PrismaClient,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { IpdAdmissionService } from './ipd-admission.service';
import { IpdDailyChartService } from './ipd-daily-chart.service';

describe('IPD daily chart (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  let admissionService: IpdAdmissionService;
  let chartService: IpdDailyChartService;

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let userId: string;
  let patientId: string;
  let bedAId: string;
  let admissionAId: string;

  const hospitalUser = () => ({
    sub: userId,
    hospitalId,
    branchId: null as string | null,
  });

  const branchAUser = () => ({
    sub: userId,
    hospitalId,
    branchId: branchAId,
  });

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    admissionService = new IpdAdmissionService(
      prisma as never,
      auditService,
      { enqueueAfterCommit: jest.fn() } as never,
    );
    chartService = new IpdDailyChartService(prisma as never, auditService);

    const hospital = await prisma.hospital.create({
      data: { name: `Chart ${runId}`, code: `CHT-${runId}` },
    });
    hospitalId = hospital.id;

    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `Chart O ${runId}`, code: `CHT-O-${runId}` },
      })
    ).id;

    branchAId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'A', code: `CHA-${runId}` },
      })
    ).id;
    branchBId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'B', code: `CHB-${runId}` },
      })
    ).id;

    const roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;
    userId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchAId,
          roleId,
          name: 'Nurse',
          email: `chart-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    patientId = (
      await prisma.patient.create({
        data: {
          hospitalId,
          branchId: branchAId,
          firstName: 'Ipd',
          lastName: 'Patient',
          phone: `9${runId.slice(0, 9)}`,
        },
      })
    ).id;

    bedAId = (
      await prisma.ipdBed.create({
        data: {
          hospitalId,
          branchId: branchAId,
          wardName: 'W1',
          roomNumber: '101',
          bedNumber: `BA-${runId}`,
          bedType: BedType.GENERAL,
          status: BedStatus.AVAILABLE,
        },
      })
    ).id;

    const admission = await admissionService.createAdmission(hospitalUser(), {
      patientId,
      branchId: branchAId,
      bedId: bedAId,
      reason: 'Daily chart test',
    });
    admissionAId = admission.id;
  });

  afterAll(async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }
    try {
      await prisma.ipdDailyChartEntry.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.ipdBedAssignment.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.ipdAdmission.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.ipdBed.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.auditLog.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.patient.deleteMany({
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

  itDb('creates, lists, and audits chart entries with author attribution', async () => {
    const vital = await chartService.addEntry(hospitalUser(), admissionAId, {
      entryType: IpdDailyChartEntryType.VITAL,
      vitalsJson: { bp: '120/80', pulse: 72 },
      recordedAt: '2030-05-10T08:00:00.000Z',
    });

    const note = await chartService.addEntry(hospitalUser(), admissionAId, {
      entryType: IpdDailyChartEntryType.NOTE,
      noteText: 'Patient stable',
    });

    expect(vital.hospitalId).toBe(hospitalId);
    expect(vital.admissionId).toBe(admissionAId);
    expect(vital.recordedByUserId).toBe(userId);

    const chart = await chartService.listChart(hospitalUser(), admissionAId);
    expect(chart.entries.length).toBeGreaterThanOrEqual(2);
    expect(chart.entries.some((e) => e.id === vital.id)).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: {
        hospitalId,
        action: 'IPD_DAILY_CHART_ENTRY_CREATE',
        entityId: vital.id,
      },
    });
    expect(audit).not.toBeNull();
    expect(audit!.userId).toBe(userId);
    expect(audit!.branchId).toBe(branchAId);

    await expect(
      chartService.addEntry(hospitalUser(), admissionAId, {
        entryType: IpdDailyChartEntryType.NOTE,
        noteText: '   ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await prisma.ipdDailyChartEntry.deleteMany({
      where: { id: { in: [vital.id, note.id] } },
    });
  });

  itDb('enforces hospital and branch isolation on admissions', async () => {
    const patientB = await prisma.patient.create({
      data: {
        hospitalId,
        branchId: branchBId,
        firstName: 'B',
        lastName: 'Patient',
        phone: `8${runId.slice(0, 9)}`,
      },
    });
    const bedB = await prisma.ipdBed.create({
      data: {
        hospitalId,
        branchId: branchBId,
        wardName: 'W2',
        roomNumber: '202',
        bedNumber: `BB-${runId}`,
        bedType: BedType.GENERAL,
        status: BedStatus.AVAILABLE,
      },
    });
    const admissionB = await admissionService.createAdmission(hospitalUser(), {
      patientId: patientB.id,
      branchId: branchBId,
      bedId: bedB.id,
    });

    try {
      await expect(
        chartService.listChart(branchAUser(), admissionB.id),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        chartService.listChart(
          { sub: userId, hospitalId: otherHospitalId, branchId: null },
          admissionAId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      await prisma.ipdDailyChartEntry.deleteMany({
        where: { admissionId: admissionB.id },
      });
      await prisma.ipdBedAssignment.deleteMany({
        where: { admissionId: admissionB.id },
      });
      await prisma.ipdAdmission.delete({ where: { id: admissionB.id } });
      await prisma.ipdBed.delete({ where: { id: bedB.id } });
      await prisma.patient.delete({ where: { id: patientB.id } });
    }
  });

  itDb('allows concurrent chart writes for the same admission', async () => {
    const results = await Promise.all([
      chartService.addEntry(hospitalUser(), admissionAId, {
        entryType: IpdDailyChartEntryType.NOTE,
        noteText: 'Concurrent A',
      }),
      chartService.addEntry(hospitalUser(), admissionAId, {
        entryType: IpdDailyChartEntryType.NOTE,
        noteText: 'Concurrent B',
      }),
    ]);

    expect(results).toHaveLength(2);
    expect(new Set(results.map((r) => r.id)).size).toBe(2);

    await prisma.ipdDailyChartEntry.deleteMany({
      where: { id: { in: results.map((r) => r.id) } },
    });
  });
});