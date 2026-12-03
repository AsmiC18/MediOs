import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { AuditLogQueryService } from './audit-log.service';
import { AuditService } from './audit.service';

describe('Audit logs (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  const queryService = new AuditLogQueryService(prisma as never);

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let actorId: string;

  const hospitalUser = {
    sub: '',
    hospitalId: '',
    branchId: null as string | null,
  };

  const branchAUser = {
    sub: '',
    hospitalId: '',
    branchId: '',
  };

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    const hospital = await prisma.hospital.create({
      data: { name: `Audit ${runId}`, code: `AUD-${runId}` },
    });
    hospitalId = hospital.id;
    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `Audit O ${runId}`, code: `AUD-O-${runId}` },
      })
    ).id;

    branchAId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'A', code: `A-${runId}` },
      })
    ).id;
    branchBId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'B', code: `B-${runId}` },
      })
    ).id;

    const roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;
    actorId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchAId,
          roleId,
          name: 'Auditor',
          email: `audit-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    hospitalUser.hospitalId = hospitalId;
    hospitalUser.sub = actorId;
    branchAUser.hospitalId = hospitalId;
    branchAUser.sub = actorId;
    branchAUser.branchId = branchAId;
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

  itDb('persists audit rows with sanitized metadata and transactional logging', async () => {
    const created = await auditService.log({
      hospitalId,
      branchId: branchAId,
      userId: actorId,
      action: 'TEST_AUDIT_ACTION',
      entity: 'Patient',
      entityId: 'patient-test',
      metadata: {
        password: 'must-not-persist',
        reason: 'integration',
      },
    });

    expect(created.id).toBeDefined();
    const stored = await prisma.auditLog.findUnique({ where: { id: created.id } });
    expect(stored!.hospitalId).toBe(hospitalId);
    expect(stored!.userId).toBe(actorId);
    const metadata = stored!.metadata as Record<string, unknown>;
    expect(metadata.password).toBe('[REDACTED]');
    expect(metadata.reason).toBe('integration');

    await prisma.$transaction(async (tx) => {
      await auditService.logInTransaction(tx, {
        hospitalId,
        branchId: branchBId,
        userId: actorId,
        action: 'TEST_AUDIT_TXN',
        entity: 'Branch',
        entityId: branchBId,
      });
    });

    const txnRow = await prisma.auditLog.findFirst({
      where: { hospitalId, action: 'TEST_AUDIT_TXN' },
    });
    expect(txnRow).not.toBeNull();
  });

  itDb('lists and filters logs with hospital and branch isolation', async () => {
    await auditService.log({
      hospitalId,
      branchId: branchAId,
      userId: actorId,
      action: 'FILTER_A',
      entity: 'Demo',
    });
    await auditService.log({
      hospitalId,
      branchId: branchBId,
      userId: actorId,
      action: 'FILTER_B',
      entity: 'Demo',
    });
    await auditService.log({
      hospitalId: otherHospitalId,
      userId: null,
      action: 'OTHER_HOSPITAL',
      entity: 'Demo',
    });

    const hospitalList = await queryService.list(hospitalUser, {
      action: 'FILTER_A',
      page: 1,
      limit: 10,
    });
    expect(hospitalList.data.length).toBeGreaterThanOrEqual(1);
    expect(hospitalList.data.every((r) => r.hospitalId === hospitalId)).toBe(true);
    expect(
      hospitalList.data.every((row) => (row as { metadata?: unknown }).metadata === undefined),
    ).toBe(true);

    const branchList = await queryService.list(branchAUser, {});
    expect(branchList.data.every((r) => r.branchId === branchAId)).toBe(true);

    await expect(
      queryService.list(hospitalUser, { branchId: branchBId, page: 1, limit: 10 }),
    ).resolves.toBeDefined();

    const foreignWhere = await queryService.buildAuthorizedWhere(
      { ...hospitalUser, hospitalId: otherHospitalId },
      { action: 'OTHER_HOSPITAL' },
    );
    const foreignRows = await prisma.auditLog.findMany({ where: foreignWhere });
    expect(foreignRows.every((r) => r.hospitalId === otherHospitalId)).toBe(true);
    expect(foreignRows.some((r) => r.hospitalId === hospitalId)).toBe(false);
  });

  itDb('rejects invalid branch filter and invalid actor FK on write', async () => {
    await expect(
      queryService.list(hospitalUser, {
        branchId: '00000000-0000-4000-8000-000000000099',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    await expect(
      auditService.log({
        hospitalId,
        userId: '00000000-0000-4000-8000-000000000099',
        action: 'BAD_ACTOR',
        entity: 'User',
      }),
    ).rejects.toMatchObject({ code: 'P2003' } satisfies Partial<Prisma.PrismaClientKnownRequestError>);

    const foreignBranch = await prisma.branch.create({
      data: { hospitalId: otherHospitalId, name: 'Foreign', code: `FB-${runId}` },
    });
    try {
      await expect(
        queryService.list(hospitalUser, { branchId: foreignBranch.id }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    } finally {
      await prisma.branch.delete({ where: { id: foreignBranch.id } });
    }
  });
});