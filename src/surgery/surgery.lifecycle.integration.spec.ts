import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  ClinicalEncounterStatus,
  ClinicalEncounterType,
  PrismaClient,
  ResourceStatus,
  ResourceType,
  SurgeryPreOpFitnessStatus,
  SurgeryRequestStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { JobService } from '../jobs/job.service';
import { DomainEventOutboxService } from '../notifications/domain-event-outbox.service';
import { PatientEngagementAppointmentService } from '../engagement/patient-engagement-appointment.service';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { SchedulingPolicyService } from '../scheduling/scheduling-policy.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { DEFAULT_SURGERY_PRE_OP_CHECKLIST } from './surgery-pre-op-checklist.constants';
import { SurgeryPreOpChecklistService } from './surgery-pre-op-checklist.service';
import { SurgeryService } from './surgery.service';

describe('Surgery lifecycle (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  const jobService = new JobService(prisma as never);
  const outboxService = new DomainEventOutboxService(prisma as never, jobService);
  const npsService = new PatientEngagementAppointmentService(jobService);
  const appointmentsService = new AppointmentsService(
    prisma as never,
    auditService,
    outboxService,
    npsService,
    new SchedulingPolicyService(prisma as never),
  );

  let surgeryService: SurgeryService;
  let checklistService: SurgeryPreOpChecklistService;

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const createdHospitalIds: string[] = [];
  const createdBranchIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdPatientIds: string[] = [];
  const createdEncounterIds: string[] = [];
  const createdResourceIds: string[] = [];

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let staffUserId: string;
  let roleId: string;
  let patientId: string;
  let encounterId: string;
  let otResourceId: string;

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

    surgeryService = new SurgeryService(
      prisma as never,
      auditService,
      appointmentsService,
      outboxService,
    );
    checklistService = new SurgeryPreOpChecklistService(prisma as never, auditService);

    const hospital = await prisma.hospital.create({
      data: { name: `Surgery ${runId}`, code: `SURG-${runId}` },
    });
    hospitalId = hospital.id;
    createdHospitalIds.push(hospitalId);
    hospitalUser.hospitalId = hospitalId;
    branchAUser.hospitalId = hospitalId;

    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `Surgery Other ${runId}`, code: `SURG-O-${runId}` },
      })
    ).id;
    createdHospitalIds.push(otherHospitalId);

    branchAId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'Theatre A', code: `TA-${runId}` },
      })
    ).id;
    branchBId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'Theatre B', code: `TB-${runId}` },
      })
    ).id;
    createdBranchIds.push(branchAId, branchBId);
    branchAUser.branchId = branchAId;

    roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;

    staffUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId: branchAId,
          roleId,
          name: 'Surgeon',
          email: `surg-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;
    createdUserIds.push(staffUserId);
    hospitalUser.sub = staffUserId;
    branchAUser.sub = staffUserId;

    patientId = (
      await prisma.patient.create({
        data: {
          hospitalId,
          branchId: branchAId,
          firstName: 'Surgery',
          lastName: 'Patient',
          phone: `7${runId.slice(0, 9)}`,
        },
      })
    ).id;
    createdPatientIds.push(patientId);

    const encounter = await prisma.clinicalEncounter.create({
      data: {
        hospitalId,
        branchId: branchAId,
        patientId,
        providerUserId: staffUserId,
        encounterType: ClinicalEncounterType.IPD,
        status: ClinicalEncounterStatus.OPEN,
      },
    });
    encounterId = encounter.id;
    createdEncounterIds.push(encounterId);

    otResourceId = (
      await prisma.resource.create({
        data: {
          hospitalId,
          branchId: branchAId,
          type: ResourceType.OPERATION_THEATRE,
          name: `OT ${runId}`,
          status: ResourceStatus.ACTIVE,
        },
      })
    ).id;
    createdResourceIds.push(otResourceId);
  });

  afterAll(async () => {
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }
    try {
      await purgeSurgeryData(createdHospitalIds);
      await prisma.clinicalEncounter.deleteMany({
        where: { id: { in: createdEncounterIds } },
      });
      await prisma.resource.deleteMany({ where: { id: { in: createdResourceIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      await prisma.role.deleteMany({ where: { hospitalId: { in: createdHospitalIds } } });
      await prisma.patient.deleteMany({ where: { id: { in: createdPatientIds } } });
      await prisma.branch.deleteMany({ where: { id: { in: createdBranchIds } } });
      await prisma.hospital.deleteMany({ where: { id: { in: createdHospitalIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  async function purgeSurgeryData(hospitalIds: string[]) {
    await prisma.surgeryPreOpChecklistItem.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.surgeryProcedureRecord.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.surgeryPostOpRecord.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.surgeryPreOpAssessment.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.job.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
    await prisma.domainEventOutbox.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.appointmentResource.deleteMany({
      where: { appointment: { hospitalId: { in: hospitalIds } } },
    });
    await prisma.surgerySchedule.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.appointment.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
    await prisma.auditLog.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
    await prisma.surgeryRequest.deleteMany({
      where: { hospitalId: { in: hospitalIds } },
    });
  }

  const itDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  };

  itDb('creates, lists, and retrieves surgery requests with patient linkage', async () => {
    let requestId: string | undefined;
    try {
      const created = await surgeryService.createRequest(hospitalUser, {
        patientId,
        encounterId,
        branchId: branchAId,
        procedureName: 'Cholecystectomy',
        procedureCode: '47562',
      });
      requestId = created.id;

      expect(created.status).toBe(SurgeryRequestStatus.REQUESTED);
      expect(created.hospitalId).toBe(hospitalId);
      expect(created.patientId).toBe(patientId);
      expect(created.encounterId).toBe(encounterId);
      expect(created.requestedByUserId).toBe(staffUserId);

      const list = await surgeryService.listRequests(hospitalUser, {
        patientId,
      });
      expect(list.some((r) => r.id === requestId)).toBe(true);

      const fetched = await surgeryService.getRequest(hospitalUser, requestId);
      expect(fetched.procedureName).toBe('Cholecystectomy');
    } finally {
      if (requestId) {
        await prisma.surgeryRequest.delete({ where: { id: requestId } });
      }
    }
  });

  itDb('records pre-op, generates checklist once, and completes items', async () => {
    let requestId: string | undefined;
    try {
      const created = await surgeryService.createRequest(hospitalUser, {
        patientId,
        encounterId,
        branchId: branchAId,
        procedureName: 'Hernia repair',
      });
      requestId = created.id;

      await surgeryService.recordPreOp(hospitalUser, requestId, {
        fitnessStatus: SurgeryPreOpFitnessStatus.FIT,
        notes: 'Cleared',
      });

      const updated = await surgeryService.getRequest(hospitalUser, requestId);
      expect(updated.status).toBe(SurgeryRequestStatus.PRE_OP);
      expect(updated.preOpAssessment).not.toBeNull();

      await expect(
        surgeryService.recordPreOp(hospitalUser, requestId, {
          fitnessStatus: SurgeryPreOpFitnessStatus.FIT,
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      const checklist1 = await checklistService.getChecklist(
        hospitalUser,
        requestId,
      );
      expect(checklist1).toHaveLength(DEFAULT_SURGERY_PRE_OP_CHECKLIST.length);

      const checklist2 = await checklistService.getChecklist(
        hospitalUser,
        requestId,
      );
      expect(checklist2).toHaveLength(DEFAULT_SURGERY_PRE_OP_CHECKLIST.length);

      const [itemA, itemB] = await Promise.all([
        checklistService.completeItem(
          hospitalUser,
          requestId,
          'consent_signed',
          'Signed',
        ),
        checklistService.completeItem(
          hospitalUser,
          requestId,
          'npo_confirmed',
        ),
      ]);
      expect(itemA.completedAt).not.toBeNull();
      expect(itemB.completedByUserId).toBe(staffUserId);
    } finally {
      if (requestId) {
        await prisma.surgeryPreOpChecklistItem.deleteMany({
          where: { surgeryRequestId: requestId },
        });
        await prisma.surgeryPreOpAssessment.deleteMany({
          where: { surgeryRequestId: requestId },
        });
        await prisma.surgeryRequest.delete({ where: { id: requestId } });
      }
    }
  });

  itDb('runs schedule, start, and complete status chain in transactions', async () => {
    let requestId: string | undefined;
    try {
      const created = await surgeryService.createRequest(hospitalUser, {
        patientId,
        encounterId,
        branchId: branchAId,
        procedureName: 'Appendectomy',
      });
      requestId = created.id;

      await surgeryService.recordPreOp(hospitalUser, requestId, {
        fitnessStatus: SurgeryPreOpFitnessStatus.FIT,
      });

      await surgeryService.scheduleRequest(hospitalUser, requestId, {
        resourceId: otResourceId,
        startAt: '2030-02-01T08:00:00.000Z',
        endAt: '2030-02-01T10:00:00.000Z',
        branchId: branchAId,
      });

      let req = await surgeryService.getRequest(hospitalUser, requestId);
      expect(req.status).toBe(SurgeryRequestStatus.SCHEDULED);
      expect(req.schedule).not.toBeNull();

      req = await surgeryService.startRequest(hospitalUser, requestId);
      expect(req.status).toBe(SurgeryRequestStatus.IN_PROGRESS);

      req = await surgeryService.completeRequest(hospitalUser, requestId);
      expect(req.status).toBe(SurgeryRequestStatus.COMPLETED);
      expect(req.completedAt).not.toBeNull();
    } finally {
      if (requestId) {
        await purgeSurgeryData([hospitalId]);
      }
    }
  });

  itDb('rejects invalid transitions and cancelled requests', async () => {
    let requestId: string | undefined;
    try {
      const created = await surgeryService.createRequest(hospitalUser, {
        patientId,
        encounterId,
        branchId: branchAId,
        procedureName: 'Minor procedure',
      });
      requestId = created.id;

      await expect(
        surgeryService.startRequest(hospitalUser, requestId),
      ).rejects.toBeInstanceOf(BadRequestException);

      await surgeryService.cancelRequest(hospitalUser, requestId, {
        cancellationReason: 'Patient deferred',
      });

      const cancelled = await surgeryService.getRequest(hospitalUser, requestId);
      expect(cancelled.status).toBe(SurgeryRequestStatus.CANCELLED);
    } finally {
      if (requestId) {
        await prisma.surgeryRequest.delete({ where: { id: requestId } });
      }
    }
  });

  itDb('enforces hospital and branch isolation', async () => {
    const patientB = await prisma.patient.create({
      data: {
        hospitalId,
        branchId: branchBId,
        firstName: 'Branch',
        lastName: 'B',
        phone: `8${runId.slice(0, 9)}`,
      },
    });
    const encounterB = await prisma.clinicalEncounter.create({
      data: {
        hospitalId,
        branchId: branchBId,
        patientId: patientB.id,
        providerUserId: staffUserId,
        encounterType: ClinicalEncounterType.OPD,
        status: ClinicalEncounterStatus.OPEN,
      },
    });
    let requestBId: string | undefined;
    try {
      const requestB = await surgeryService.createRequest(hospitalUser, {
        patientId: patientB.id,
        encounterId: encounterB.id,
        branchId: branchBId,
        procedureName: 'Branch B surgery',
      });
      requestBId = requestB.id;

      await expect(
        surgeryService.getRequest(branchAUser, requestBId),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        surgeryService.getRequest(
          { ...hospitalUser, hospitalId: otherHospitalId },
          requestBId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      if (requestBId) {
        await prisma.surgeryRequest.delete({ where: { id: requestBId } });
      }
      await prisma.clinicalEncounter.delete({ where: { id: encounterB.id } });
      await prisma.patient.delete({ where: { id: patientB.id } });
    }
  });

  itDb('tolerates concurrent checklist materialization without duplicates', async () => {
    let requestId: string | undefined;
    try {
      const created = await surgeryService.createRequest(hospitalUser, {
        patientId,
        encounterId,
        branchId: branchAId,
        procedureName: 'Concurrent checklist',
      });
      requestId = created.id;

      const results = await Promise.all([
        checklistService.getChecklist(hospitalUser, requestId),
        checklistService.getChecklist(hospitalUser, requestId),
      ]);

      for (const rows of results) {
        expect(rows.length).toBeGreaterThan(0);
      }

      const count = await prisma.surgeryPreOpChecklistItem.count({
        where: { surgeryRequestId: requestId },
      });
      expect(count).toBe(DEFAULT_SURGERY_PRE_OP_CHECKLIST.length);
    } finally {
      if (requestId) {
        await prisma.surgeryPreOpChecklistItem.deleteMany({
          where: { surgeryRequestId: requestId },
        });
        await prisma.surgeryRequest.delete({ where: { id: requestId } });
      }
    }
  });
});