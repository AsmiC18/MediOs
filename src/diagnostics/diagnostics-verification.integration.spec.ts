import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ClinicalEncounterStatus,
  ClinicalEncounterType,
  DiagnosticOrderItemStatus,
  DiagnosticOrderStatus,
  DiagnosticResultFlag,
  PrismaClient,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { DIAGNOSTIC_ORDER_BILLING_EVENT_TYPE } from '../billing/department/department-billing-event.util';
import { DepartmentBillingEnqueueService } from '../billing/department/department-billing-enqueue.service';
import { JobService } from '../jobs/job.service';
import { DomainEventOutboxService } from '../notifications/domain-event-outbox.service';
import { mapPortalDiagnostics } from '../portal/portal-records/portal-record-response.mapper';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { DIAGNOSTICS_VERIFY_PERMISSION } from './diagnostics.permissions';
import { DiagnosticsService } from './diagnostics.service';

describe('Diagnostic verification safety (integration)', () => {
  const prisma = new PrismaClient();
  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchId: string;
  let techId: string;
  let supervisorId: string;
  let unprivilegedId: string;
  let patientId: string;
  let otherPatientId: string;
  let otherHospitalPatientId: string;
  let service: DiagnosticsService;

  const tech = () => ({ sub: techId, hospitalId, branchId: null as string | null });
  const supervisor = () => ({
    sub: supervisorId,
    hospitalId,
    branchId: null as string | null,
  });
  const unprivileged = () => ({
    sub: unprivilegedId,
    hospitalId,
    branchId: null as string | null,
  });

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    const jobService = new JobService(prisma as never);
    const outboxService = new DomainEventOutboxService(prisma as never, jobService);
    service = new DiagnosticsService(
      prisma as never,
      new AuditService(prisma as never),
      outboxService,
      new DepartmentBillingEnqueueService(
        prisma as never,
        outboxService,
        jobService,
        new AuditService(prisma as never),
      ),
    );

    const hospital = await prisma.hospital.create({
      data: { name: `Verify ${runId}`, code: `VF-${runId}` },
    });
    hospitalId = hospital.id;
    const otherHospital = await prisma.hospital.create({
      data: { name: `Verify other ${runId}`, code: `VO-${runId}` },
    });
    otherHospitalId = otherHospital.id;

    const branch = await prisma.branch.create({
      data: { hospitalId, name: 'Lab', code: `VL-${runId}` },
    });
    branchId = branch.id;

    const verifyRole = await prisma.role.create({
      data: { hospitalId, name: `Verify-${runId}` },
    });
    await grantDiagnosticsVerify(prisma, verifyRole.id);
    const plainRole = await prisma.role.create({
      data: { hospitalId, name: `Plain-${runId}` },
    });

    techId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId,
          roleId: verifyRole.id,
          name: 'Tech',
          email: `verify-tech-${runId}@example.com`,
          passwordHash: 'hash',
        },
      })
    ).id;
    supervisorId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId,
          roleId: verifyRole.id,
          name: 'Supervisor',
          email: `verify-sup-${runId}@example.com`,
          passwordHash: 'hash',
        },
      })
    ).id;
    unprivilegedId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId,
          roleId: plainRole.id,
          name: 'No Verify',
          email: `verify-none-${runId}@example.com`,
          passwordHash: 'hash',
        },
      })
    ).id;

    patientId = await createPatient(hospitalId, `91${runId.slice(-8)}`);
    otherPatientId = await createPatient(hospitalId, `92${runId.slice(-8)}`);
    otherHospitalPatientId = await createPatient(
      otherHospitalId,
      `93${runId.slice(-8)}`,
    );
  });

  afterAll(async () => {
    if (dbAvailable) {
      await prisma.$disconnect();
    }
  });

  async function createPatient(ownerHospitalId: string, phone: string) {
    const patient = await prisma.patient.create({
      data: {
        hospitalId: ownerHospitalId,
        branchId: ownerHospitalId === hospitalId ? branchId : null,
        firstName: 'Pat',
        lastName: phone,
        phone,
      },
    });
    return patient.id;
  }

  async function seedProcessingOrder(ownerPatientId: string) {
    const encounter = await prisma.clinicalEncounter.create({
      data: {
        hospitalId,
        branchId,
        patientId: ownerPatientId,
        providerUserId: techId,
        encounterType: ClinicalEncounterType.OPD,
        status: ClinicalEncounterStatus.OPEN,
      },
    });
    const order = await service.createOrder(tech(), {
      encounterId: encounter.id,
      tests: [
        {
          testCode: 'CBC',
          testName: 'Complete Blood Count',
          specimenType: 'Blood',
        },
      ],
    });
    await service.collectSample(tech(), order.id);
    await service.startProcessing(tech(), order.id);
    const item = (
      await prisma.diagnosticOrder.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      })
    ).items[0];
    return { orderId: order.id, itemId: item.id };
  }

  async function billingEvents(orderId: string) {
    return prisma.domainEventOutbox.findMany({
      where: {
        hospitalId,
        eventType: DIAGNOSTIC_ORDER_BILLING_EVENT_TYPE,
        entityId: orderId,
      },
    });
  }

  it('rejects completion before verification and does not enqueue billing', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { orderId, itemId } = await seedProcessingOrder(patientId);
    await service.enterResult(tech(), itemId, {
      resultValue: 'PRELIM-9.9',
      resultFlag: DiagnosticResultFlag.HIGH,
      resultNotes: 'preliminary note',
    });

    await expect(service.completeOrder(tech(), orderId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.completeOrder(tech(), orderId)).rejects.toThrow(
      /must be verified before completion/,
    );

    const stored = await prisma.diagnosticOrder.findUniqueOrThrow({
      where: { id: orderId },
    });
    expect(stored.status).toBe(DiagnosticOrderStatus.PROCESSING);
    expect(await billingEvents(orderId)).toHaveLength(0);
  });

  it('rejects self-verification and verification without diagnostics:verify', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { itemId } = await seedProcessingOrder(patientId);
    await service.enterResult(tech(), itemId, { resultValue: '11.0' });

    await expect(service.verifyResult(tech(), itemId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.verifyResult(tech(), itemId)).rejects.toThrow(
      /cannot verify a result they entered/,
    );
    await expect(service.verifyResult(unprivileged(), itemId)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('completes after a different user verifies and then emits billing', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { orderId, itemId } = await seedProcessingOrder(patientId);
    await service.enterResult(tech(), itemId, { resultValue: '12.5' });
    const verified = await service.verifyResult(supervisor(), itemId);
    expect(verified.status).toBe(DiagnosticOrderItemStatus.VERIFIED);

    const completed = await service.completeOrder(supervisor(), orderId);
    expect(completed.status).toBe(DiagnosticOrderStatus.COMPLETED);
    expect(await billingEvents(orderId)).toHaveLength(1);
  });

  it('hides preliminary results from the portal and shows them after verification', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { orderId, itemId } = await seedProcessingOrder(patientId);
    await service.enterResult(tech(), itemId, {
      resultValue: 'PRELIM-9.9',
      resultFlag: DiagnosticResultFlag.HIGH,
      resultNotes: 'do not release',
    });

    const hidden = await service.getPatientDiagnosticsForPortal(
      { hospitalId, branchId: null },
      patientId,
    );
    const hiddenTest = hidden.orders.find((order) => order.id === orderId)?.tests[0];
    expect(hiddenTest?.resultValue).toBeNull();
    expect(hiddenTest?.resultFlag).toBeNull();
    expect(hiddenTest?.verifiedAt).toBeNull();
    expect(JSON.stringify(hidden)).not.toContain('PRELIM-9.9');
    expect(JSON.stringify(hidden)).not.toContain('do not release');

    const hiddenMapped = mapPortalDiagnostics(hidden);
    expect(JSON.stringify(hiddenMapped)).not.toContain('PRELIM-9.9');
    expect(JSON.stringify(hiddenMapped)).not.toContain('HIGH');

    await service.verifyResult(supervisor(), itemId);
    const released = await service.getPatientDiagnosticsForPortal(
      { hospitalId, branchId: null },
      patientId,
    );
    const releasedTest = released.orders.find((order) => order.id === orderId)
      ?.tests[0];
    expect(releasedTest?.resultValue).toBe('PRELIM-9.9');
    expect(releasedTest?.status).toBe(DiagnosticOrderItemStatus.VERIFIED);
    const releasedMapped = mapPortalDiagnostics(released);
    const mappedTest = releasedMapped.orders.find((order) => order.id === orderId)
      ?.tests[0];
    expect(mappedTest?.resultValue).toBe('PRELIM-9.9');
    expect(mappedTest?.resultFlag).toBe(DiagnosticResultFlag.HIGH);
  });

  it('keeps hospital and patient isolation on portal diagnostics', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { orderId, itemId } = await seedProcessingOrder(patientId);
    await service.enterResult(tech(), itemId, { resultValue: 'OWN-RESULT' });
    await service.verifyResult(supervisor(), itemId);

    const { orderId: otherOrderId } = await seedProcessingOrder(otherPatientId);

    const own = await service.getPatientDiagnosticsForPortal(
      { hospitalId, branchId: null },
      patientId,
    );
    expect(own.orders.some((order) => order.id === orderId)).toBe(true);
    expect(own.orders.some((order) => order.id === otherOrderId)).toBe(false);

    await expect(
      service.getPatientDiagnosticsForPortal(
        { hospitalId, branchId: null },
        otherHospitalPatientId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not let a concurrent result edit bypass verification', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { orderId, itemId } = await seedProcessingOrder(patientId);
    await service.enterResult(tech(), itemId, { resultValue: '10.0' });
    await service.verifyResult(supervisor(), itemId);

    const raced = await Promise.allSettled([
      service.completeOrder(supervisor(), orderId),
      service.enterResult(tech(), itemId, {
        resultValue: 'RACE-99',
        resultFlag: DiagnosticResultFlag.HIGH,
      }),
    ]);

    expect(raced.filter((result) => result.status === 'fulfilled')).toHaveLength(1);

    const stored = await prisma.diagnosticOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true },
    });
    const billing = await billingEvents(orderId);

    if (stored.status === DiagnosticOrderStatus.COMPLETED) {
      expect(
        stored.items.every(
          (item) =>
            item.status === DiagnosticOrderItemStatus.VERIFIED &&
            item.verifiedAt != null &&
            item.resultValue !== 'RACE-99',
        ),
      ).toBe(true);
      expect(billing).toHaveLength(1);
    } else {
      expect(stored.status).toBe(DiagnosticOrderStatus.PROCESSING);
      expect(
        stored.items.every(
          (item) => item.status !== DiagnosticOrderItemStatus.VERIFIED,
        ),
      ).toBe(true);
      expect(billing).toHaveLength(0);
    }
  });

  it('still cancels an unverified processing order', async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }

    const { orderId } = await seedProcessingOrder(patientId);
    const cancelled = await service.cancelOrder(tech(), orderId);
    expect(cancelled.status).toBe(DiagnosticOrderStatus.CANCELLED);
    expect(await billingEvents(orderId)).toHaveLength(0);
  });
});

async function grantDiagnosticsVerify(
  prisma: PrismaClient,
  roleId: string,
): Promise<void> {
  const permission = await prisma.permission.upsert({
    where: { name: DIAGNOSTICS_VERIFY_PERMISSION },
    update: {},
    create: {
      name: DIAGNOSTICS_VERIFY_PERMISSION,
      description: 'Verify diagnostic results entered by another user',
    },
  });
  await prisma.rolePermission.upsert({
    where: {
      roleId_permissionId: { roleId, permissionId: permission.id },
    },
    update: {},
    create: { roleId, permissionId: permission.id },
  });
}
