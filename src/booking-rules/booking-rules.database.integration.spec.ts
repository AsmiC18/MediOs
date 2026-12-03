import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaClient, ResourceStatus, ResourceType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { JobService } from '../jobs/job.service';
import { DomainEventOutboxService } from '../notifications/domain-event-outbox.service';
import { PatientEngagementAppointmentService } from '../engagement/patient-engagement-appointment.service';
import { AppointmentsService } from '../scheduling/appointments/appointments.service';
import { SchedulingPolicyService } from '../scheduling/scheduling-policy.service';
import {
  BOOKING_TOO_SOON_MESSAGE,
} from '../scheduling/scheduling-booking-policy.util';
import { setSchedulingNowForTests } from '../scheduling/scheduling-clock';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { BookingRulesService } from './booking-rules.service';

describe('Booking rules (PostgreSQL integration)', () => {
  const prisma = new PrismaClient();
  const rulesService = new BookingRulesService(
    prisma as never,
    new AuditService(prisma as never),
  );

  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let otherHospitalId: string;
  let branchId: string;
  let patientId: string;
  let resourceId: string;
  let staffUserId: string;
  let appointmentsService: AppointmentsService;

  const hospitalUser = { sub: '', hospitalId: '', branchId: null as string | null };

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    const policy = new SchedulingPolicyService(prisma as never);
    const jobService = new JobService(prisma as never);
    appointmentsService = new AppointmentsService(
      prisma as never,
      new AuditService(prisma as never),
      new DomainEventOutboxService(prisma as never, jobService),
      new PatientEngagementAppointmentService(jobService),
      policy,
    );

    hospitalId = (
      await prisma.hospital.create({
        data: { name: `BR ${runId}`, code: `BR-${runId}` },
      })
    ).id;
    otherHospitalId = (
      await prisma.hospital.create({
        data: { name: `BR-O ${runId}`, code: `BR-O-${runId}` },
      })
    ).id;
    hospitalUser.hospitalId = hospitalId;

    branchId = (
      await prisma.branch.create({
        data: { hospitalId, name: 'Main', code: `BRM-${runId}` },
      })
    ).id;

    const roleId = (await prisma.role.create({ data: { hospitalId, name: `R-${runId}` } })).id;
    staffUserId = (
      await prisma.user.create({
        data: {
          hospitalId,
          branchId,
          roleId,
          name: 'Admin',
          email: `br-${runId}@test.com`,
          passwordHash: 'hash',
        },
      })
    ).id;
    hospitalUser.sub = staffUserId;

    patientId = (
      await prisma.patient.create({
        data: {
          hospitalId,
          branchId,
          phone: `9${runId.slice(0, 9)}`,
          firstName: 'Book',
        },
      })
    ).id;

    resourceId = (
      await prisma.resource.create({
        data: {
          hospitalId,
          branchId,
          type: ResourceType.DOCTOR,
          name: 'Dr BR',
          status: ResourceStatus.ACTIVE,
        },
      })
    ).id;
  });

  afterAll(async () => {
    setSchedulingNowForTests(null);
    if (!dbAvailable) {
      failIfDatabaseUnavailable(dbAvailable);
      return;
    }
    try {
      await prisma.job.deleteMany({ where: { hospitalId: { in: [hospitalId, otherHospitalId] } } });
      await prisma.domainEventOutbox.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.appointmentResource.deleteMany({
        where: { appointment: { hospitalId: { in: [hospitalId, otherHospitalId] } } },
      });
      await prisma.appointment.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.auditLog.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.hospital.updateMany({
        where: { id: { in: [hospitalId, otherHospitalId] } },
        data: { defaultBookingRuleId: null },
      });
      await prisma.branch.updateMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
        data: { bookingRuleId: null },
      });
      await prisma.bookingRule.deleteMany({
        where: { hospitalId: { in: [hospitalId, otherHospitalId] } },
      });
      await prisma.resource.deleteMany({ where: { hospitalId: { in: [hospitalId, otherHospitalId] } } });
      await prisma.patient.deleteMany({ where: { hospitalId: { in: [hospitalId, otherHospitalId] } } });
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

  itDb('manages rules and applies branch override through appointments', async () => {
    let ruleId: string | undefined;
    try {
      await expect(
        rulesService.create(hospitalUser, {
          minDurationMinutes: 60,
          maxDurationMinutes: 30,
          slotDurationMinutes: 15,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      const rule = await rulesService.create(hospitalUser, {
        minDurationMinutes: 15,
        maxDurationMinutes: 120,
        slotDurationMinutes: 15,
        minimumAdvanceMinutes: 120,
      });
      ruleId = rule.id;

      await rulesService.setHospitalDefault(hospitalUser, ruleId);
      await rulesService.assignBranch(hospitalUser, ruleId, branchId);

      const branch = await prisma.branch.findUnique({ where: { id: branchId } });
      expect(branch!.bookingRuleId).toBe(ruleId);

      setSchedulingNowForTests(new Date('2030-03-01T10:00:00.000Z'));

      await expect(
        appointmentsService.create(hospitalUser, {
          patientId,
          branchId,
          resourceIds: [resourceId],
          startAt: '2030-03-01T11:00:00.000Z',
          endAt: '2030-03-01T11:30:00.000Z',
        }),
      ).rejects.toThrow(BOOKING_TOO_SOON_MESSAGE);

      const appt = await appointmentsService.create(hospitalUser, {
        patientId,
        branchId,
        resourceIds: [resourceId],
        startAt: '2030-03-01T14:00:00.000Z',
        endAt: '2030-03-01T14:30:00.000Z',
      });
      expect(appt.id).toBeDefined();

      await prisma.appointmentResource.deleteMany({ where: { appointmentId: appt.id } });
      await prisma.appointment.delete({ where: { id: appt.id } });

      await rulesService.remove(hospitalUser, ruleId);
      ruleId = undefined;
    } finally {
      setSchedulingNowForTests(null);
      if (ruleId) {
        await prisma.bookingRule.delete({ where: { id: ruleId } }).catch(() => undefined);
      }
    }
  });

  itDb('rejects cross-hospital access', async () => {
    const rule = await rulesService.create(hospitalUser, {
      minDurationMinutes: 15,
      maxDurationMinutes: 60,
      slotDurationMinutes: 15,
    });
    try {
      await expect(
        rulesService.findOne({ ...hospitalUser, hospitalId: otherHospitalId }, rule.id),
      ).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      await prisma.bookingRule.delete({ where: { id: rule.id } });
    }
  });
});