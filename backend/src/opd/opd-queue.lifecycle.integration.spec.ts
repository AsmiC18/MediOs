import {
  AppointmentStatus,
  OpdQueuePriority,
  OpdQueueStatus,
  PrismaClient,
  ResourceStatus,
  ResourceType,
} from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { JobService } from '../jobs/job.service';
import { DomainEventOutboxService } from '../notifications/domain-event-outbox.service';
import { PatientEngagementAppointmentService } from '../engagement/patient-engagement-appointment.service';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { SchedulingPolicyService } from '../scheduling/scheduling-policy.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { toQueueDate } from './utils/opd-date.util';
import { OpdQueueService } from './opd-queue.service';

describe('OPD queue lifecycle (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const auditService = new AuditService(prisma as never);
  const jobService = new JobService(prisma as never);
  const outboxService = new DomainEventOutboxService(
    prisma as never,
    jobService,
  );
  const npsService = new PatientEngagementAppointmentService(jobService);

  let appointmentsService: AppointmentsService;
  let opdQueueService: OpdQueueService;

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const queueDay = '2029-06-15';

  const createdHospitalIds: string[] = [];
  const createdBranchIds: string[] = [];
  const createdPatientIds: string[] = [];
  const createdResourceIds: string[] = [];
  const createdAppointmentIds: string[] = [];
  const createdQueueIds: string[] = [];

  let hospitalId: string;
  let otherHospitalId: string;
  let branchAId: string;
  let branchBId: string;
  let patientId: string;
  let resourceId: string;
  let resourceBranchBId: string;
  let staffUserId: string;
  let roleId: string;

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

    appointmentsService = new AppointmentsService(
      prisma as never,
      auditService,
      outboxService,
      npsService,
      new SchedulingPolicyService(prisma as never),
    );
    opdQueueService = new OpdQueueService(prisma as never, auditService);

    const hospital = await prisma.hospital.create({
      data: { name: `OPD ${runId}`, code: `OPD-${runId}` },
    });
    hospitalId = hospital.id;
    createdHospitalIds.push(hospitalId);
    hospitalUser.hospitalId = hospitalId;
    branchAUser.hospitalId = hospitalId;

    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `OPD Other ${runId}`, code: `OPD-O-${runId}` },
      })
    ).id;
    createdHospitalIds.push(otherHospitalId);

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
    createdBranchIds.push(branchAId, branchBId);
    branchAUser.branchId = branchAId;

    patientId = (
      await prisma.patient.create({
        data: {
          hospitalId,
          branchId: branchAId,
          phone: `7${runId.replace(/\D/g, '').slice(0, 9)}`.slice(0, 15),
          firstName: 'Opd',
          lastName: 'Queue',
        },
      })
    ).id;
    createdPatientIds.push(patientId);

    resourceId = (
      await prisma.resource.create({
        data: {
          hospitalId,
          branchId: branchAId,
          type: ResourceType.DOCTOR,
          name: `Dr ${runId}`,
          status: ResourceStatus.ACTIVE,
        },
      })
    ).id;
    createdResourceIds.push(resourceId);

    resourceBranchBId = (
      await prisma.resource.create({
        data: {
          hospitalId,
          branchId: branchBId,
          type: ResourceType.DOCTOR,
          name: `Dr B ${runId}`,
          status: ResourceStatus.ACTIVE,
        },
      })
    ).id;
    createdResourceIds.push(resourceBranchBId);

    roleId = (
      await prisma.role.create({
        data: { hospitalId, name: `OPD-${runId}` },
      })
    ).id;

    staffUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          roleId,
          name: 'OPD Staff',
          email: `opd-staff-${runId}@test.com`,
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
      await prisma.opdQueueEntry.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.job.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.domainEventOutbox.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.appointmentResource.deleteMany({
        where: { appointment: { hospitalId: { in: createdHospitalIds } } },
      });
      await prisma.appointment.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.resource.deleteMany({
        where: { id: { in: createdResourceIds } },
      });
      await prisma.user.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.role.deleteMany({
        where: { hospitalId: { in: createdHospitalIds } },
      });
      await prisma.patient.deleteMany({
        where: { id: { in: createdPatientIds } },
      });
      await prisma.branch.deleteMany({
        where: { id: { in: createdBranchIds } },
      });
      await prisma.hospital.deleteMany({
        where: { id: { in: createdHospitalIds } },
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

  let slot = 0;

  async function createAppointment(branchId = branchAId) {
    slot += 1;
    const hour = 8 + slot;
    const appt = await appointmentsService.create(hospitalUser, {
      patientId,
      branchId,
      resourceIds: [branchId === branchBId ? resourceBranchBId : resourceId],
      startAt: `${queueDay}T${String(hour).padStart(2, '0')}:00:00.000Z`,
      endAt: `${queueDay}T${String(hour).padStart(2, '0')}:30:00.000Z`,
      reason: 'OPD',
    });
    createdAppointmentIds.push(appt.id);
    return appt;
  }

  async function cleanupAppointmentsAndQueue(ids: string[]) {
    await prisma.opdQueueEntry.deleteMany({
      where: { appointmentId: { in: ids } },
    });
    await prisma.appointmentResource.deleteMany({
      where: { appointmentId: { in: ids } },
    });
    await prisma.appointment.deleteMany({ where: { id: { in: ids } } });
    for (const id of ids) {
      const idx = createdAppointmentIds.indexOf(id);
      if (idx >= 0) {
        createdAppointmentIds.splice(idx, 1);
      }
    }
  }

  function pickNextWaiting(
    entries: Array<{ id: string; status: OpdQueueStatus; tokenNumber: number }>,
  ) {
    const waiting = entries
      .filter((e) => e.status === OpdQueueStatus.WAITING)
      .sort((a, b) => a.tokenNumber - b.tokenNumber);
    return waiting[0];
  }

  itDb(
    'runs full queue lifecycle with ordering, tokens, and appointment sync',
    async () => {
      const appt1 = await createAppointment();
      const appt2 = await createAppointment();
      const localIds = [appt1.id, appt2.id];

      try {
        const entry1 = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: appt1.id,
        });
        const entry2 = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: appt2.id,
        });
        createdQueueIds.push(entry1.id, entry2.id);

        expect(entry1.tokenNumber).toBeLessThan(entry2.tokenNumber);
        expect(entry1.status).toBe(OpdQueueStatus.WAITING);
        expect(entry1.patientId).toBe(patientId);
        expect(entry1.appointmentId).toBe(appt1.id);
        expect(toQueueDate(new Date(appt1.startAt)).toISOString()).toBe(
          toQueueDate(new Date(queueDay)).toISOString(),
        );

        const queue = await opdQueueService.listQueue(hospitalUser, {
          date: queueDay,
          branchId: branchAId,
        });
        expect(queue).toHaveLength(2);
        expect(queue[0]!.tokenNumber).toBeLessThanOrEqual(
          queue[1]!.tokenNumber,
        );

        await opdQueueService.updatePriority(hospitalUser, entry2.id, {
          priority: OpdQueuePriority.URGENT,
        });

        const reordered = await opdQueueService.listQueue(hospitalUser, {
          date: queueDay,
        });
        expect(reordered[0]!.id).toBe(entry2.id);
        expect(reordered[0]!.priority).toBe(OpdQueuePriority.URGENT);

        const next = pickNextWaiting(reordered);
        expect(next).toBeDefined();

        const called = await opdQueueService.callPatient(
          hospitalUser,
          next!.id,
        );
        expect(called.status).toBe(OpdQueueStatus.CALLED);
        expect(called.calledAt).not.toBeNull();

        const inConsult = await opdQueueService.startConsultation(
          hospitalUser,
          next!.id,
        );
        expect(inConsult.status).toBe(OpdQueueStatus.IN_CONSULTATION);

        const completed = await opdQueueService.completeConsultation(
          hospitalUser,
          next!.id,
        );
        expect(completed.status).toBe(OpdQueueStatus.COMPLETED);

        const appointment = await prisma.appointment.findUnique({
          where: { id: appt1.id },
        });
        expect(appointment!.status).toBe(AppointmentStatus.COMPLETED);

        const row = await prisma.opdQueueEntry.findUnique({
          where: { id: entry1.id },
        });
        expect(row!.hospitalId).toBe(hospitalId);
        expect(row!.branchId).toBe(branchAId);
      } finally {
        await cleanupAppointmentsAndQueue(localIds);
      }
    },
  );

  itDb('rejects duplicate check-in and invalid transitions', async () => {
    const appt = await createAppointment();
    try {
      const entry = await opdQueueService.checkIn(hospitalUser, {
        appointmentId: appt.id,
      });

      await expect(
        opdQueueService.checkIn(hospitalUser, { appointmentId: appt.id }),
      ).rejects.toBeInstanceOf(ConflictException);

      await expect(
        opdQueueService.completeConsultation(hospitalUser, entry.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    } finally {
      await cleanupAppointmentsAndQueue([appt.id]);
    }
  });

  itDb(
    'cancels queue entry and marks no-show with appointment update',
    async () => {
      const apptCancel = await createAppointment();
      const apptNoShow = await createAppointment();
      const ids = [apptCancel.id, apptNoShow.id];
      try {
        const cancelEntry = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: apptCancel.id,
        });
        await opdQueueService.cancelQueueEntry(hospitalUser, cancelEntry.id);
        const cancelled = await prisma.opdQueueEntry.findUnique({
          where: { id: cancelEntry.id },
        });
        expect(cancelled!.status).toBe(OpdQueueStatus.CANCELLED);

        const noShowEntry = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: apptNoShow.id,
        });
        await opdQueueService.markNoShow(hospitalUser, noShowEntry.id);
        const appt = await prisma.appointment.findUnique({
          where: { id: apptNoShow.id },
        });
        expect(appt!.status).toBe(AppointmentStatus.NO_SHOW);
      } finally {
        await cleanupAppointmentsAndQueue(ids);
      }
    },
  );

  itDb('enforces hospital and branch isolation', async () => {
    const apptA = await createAppointment(branchAId);
    const apptB = await createAppointment(branchBId);
    try {
      const entryB = await opdQueueService.checkIn(hospitalUser, {
        appointmentId: apptB.id,
      });

      await expect(
        opdQueueService.getQueueEntry(branchAUser, entryB.id),
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        opdQueueService.checkIn(
          { ...hospitalUser, hospitalId: otherHospitalId },
          { appointmentId: apptA.id },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      const otherEntry = await prisma.opdQueueEntry.create({
        data: {
          hospitalId: otherHospitalId,
          appointmentId: (
            await prisma.appointment.create({
              data: {
                hospitalId: otherHospitalId,
                patientId: (
                  await prisma.patient.create({
                    data: {
                      hospitalId: otherHospitalId,
                      phone: `8${runId.slice(0, 9)}`,
                      firstName: 'X',
                    },
                  })
                ).id,
                status: AppointmentStatus.SCHEDULED,
                startAt: new Date(`${queueDay}T12:00:00.000Z`),
                endAt: new Date(`${queueDay}T12:30:00.000Z`),
              },
            })
          ).id,
          patientId: (await prisma.patient.findFirst({
            where: { hospitalId: otherHospitalId },
          }))!.id,
          queueDate: toQueueDate(new Date(`${queueDay}T12:00:00.000Z`)),
          tokenNumber: 99,
          status: OpdQueueStatus.WAITING,
        },
      });
      try {
        await expect(
          opdQueueService.getQueueEntry(hospitalUser, otherEntry.id),
        ).rejects.toBeInstanceOf(NotFoundException);
      } finally {
        await prisma.opdQueueEntry.delete({ where: { id: otherEntry.id } });
        await prisma.appointment.deleteMany({
          where: { hospitalId: otherHospitalId },
        });
        await prisma.patient.deleteMany({
          where: { hospitalId: otherHospitalId },
        });
      }
    } finally {
      await cleanupAppointmentsAndQueue([apptA.id, apptB.id]);
    }
  });

  itDb('assigns unique token numbers under parallel check-in', async () => {
    const appt1 = await createAppointment();
    const appt2 = await createAppointment();
    const ids = [appt1.id, appt2.id];
    try {
      const [e1, e2] = await Promise.all([
        opdQueueService.checkIn(hospitalUser, { appointmentId: appt1.id }),
        opdQueueService.checkIn(hospitalUser, { appointmentId: appt2.id }),
      ]);
      expect(e1.tokenNumber).not.toBe(e2.tokenNumber);
      expect(new Set([e1.tokenNumber, e2.tokenNumber]).size).toBe(2);
    } finally {
      await cleanupAppointmentsAndQueue(ids);
    }
  });

  itDb(
    'does not complete a cancelled appointment and permits stale consultation cleanup',
    async () => {
      const appointment = await createAppointment();
      try {
        const entry = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: appointment.id,
        });
        await opdQueueService.callPatient(hospitalUser, entry.id);
        await opdQueueService.startConsultation(hospitalUser, entry.id);
        await appointmentsService.cancel(hospitalUser, appointment.id);
        await expect(
          opdQueueService.completeConsultation(hospitalUser, entry.id),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(
          (await opdQueueService.cancelQueueEntry(hospitalUser, entry.id))
            .status,
        ).toBe(OpdQueueStatus.CANCELLED);
        expect(
          (
            await prisma.appointment.findUniqueOrThrow({
              where: { id: appointment.id },
            })
          ).status,
        ).toBe(AppointmentStatus.CANCELLED);
      } finally {
        await cleanupAppointmentsAndQueue([appointment.id]);
      }
    },
  );

  itDb(
    'requires a new token after an appointment moves to another queue date',
    async () => {
      const appointment = await createAppointment();
      try {
        const entry = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: appointment.id,
        });
        await prisma.appointment.update({
          where: { id: appointment.id },
          data: {
            startAt: new Date('2029-06-16T10:00:00Z'),
            endAt: new Date('2029-06-16T10:30:00Z'),
          },
        });
        await expect(
          opdQueueService.callPatient(hospitalUser, entry.id),
        ).rejects.toBeInstanceOf(ConflictException);
        await opdQueueService.cancelQueueEntry(hospitalUser, entry.id);
        const replacement = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: appointment.id,
        });
        expect(replacement.queueDate.toISOString().slice(0, 10)).toBe(
          '2029-06-16',
        );
      } finally {
        await cleanupAppointmentsAndQueue([appointment.id]);
      }
    },
  );

  itDb(
    'creates only one queue entry when the same appointment is checked in concurrently',
    async () => {
      const appointment = await createAppointment();
      try {
        const results = await Promise.allSettled([
          opdQueueService.checkIn(hospitalUser, {
            appointmentId: appointment.id,
          }),
          opdQueueService.checkIn(hospitalUser, {
            appointmentId: appointment.id,
          }),
        ]);
        expect(
          results.filter((result) => result.status === 'fulfilled'),
        ).toHaveLength(1);
        expect(
          await prisma.opdQueueEntry.count({
            where: { appointmentId: appointment.id },
          }),
        ).toBe(1);
      } finally {
        await cleanupAppointmentsAndQueue([appointment.id]);
      }
    },
  );

  itDb(
    'rejects duplicate call actions instead of silently overwriting their timestamp',
    async () => {
      const appointment = await createAppointment();
      try {
        const entry = await opdQueueService.checkIn(hospitalUser, {
          appointmentId: appointment.id,
        });
        const results = await Promise.allSettled([
          opdQueueService.callPatient(hospitalUser, entry.id),
          opdQueueService.callPatient(hospitalUser, entry.id),
        ]);
        expect(
          results.filter((result) => result.status === 'fulfilled'),
        ).toHaveLength(1);
        expect(
          (await opdQueueService.getQueueEntry(hospitalUser, entry.id)).status,
        ).toBe(OpdQueueStatus.CALLED);
      } finally {
        await cleanupAppointmentsAndQueue([appointment.id]);
      }
    },
  );
});
