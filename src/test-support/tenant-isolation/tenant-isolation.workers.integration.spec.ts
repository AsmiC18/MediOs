import { JOB_TYPES } from '../../jobs/job-types.constants';
import { JobPermanentFailureError } from '../../jobs/job-permanent-failure.error';
import { DomainEventOutboxService } from '../../notifications/domain-event-outbox.service';
import { PharmacyPrescriptionProcessJobHandler } from '../../pharmacy/jobs/pharmacy-prescription-process.job-handler';
import { PharmacyPrescriptionProcessService } from '../../pharmacy/jobs/pharmacy-prescription-process.service';
import { CLINICAL_PRESCRIPTION_CREATED_EVENT_TYPE } from '../../clinical/events/clinical-prescription-event.util';
import {
  createTenantIsolationContext,
} from './tenant-isolation.harness';

describe('Tenant isolation — background workers (PostgreSQL)', () => {
  const ctx = createTenantIsolationContext();

  beforeAll(() => ctx.connect());
  afterAll(() => ctx.teardown());

  const { itIso } = ctx;

  itIso('job hospitalId is persisted on enqueue', async () => {
    const world = ctx.world!;
    const job = await ctx.services!.jobService.enqueue({
      hospitalId: world.hospitalAId,
      branchId: world.branchA1Id,
      type: 'tenant.isolation.probe',
      idempotencyKey: `tenant-job-${world.runId}`,
      payload: { probe: true },
      maxAttempts: 3,
    });
    expect(job.hospitalId).toBe(world.hospitalAId);
    await ctx.prisma!.job.delete({ where: { id: job.id } });
  });

  itIso('pharmacy worker rejects Hospital A job processing Hospital B outbox', async () => {
    const world = ctx.world!;
    const outboxB = await ctx.prisma!.domainEventOutbox.create({
      data: {
        hospitalId: world.hospitalBId,
        eventType: CLINICAL_PRESCRIPTION_CREATED_EVENT_TYPE,
        entityType: 'Prescription',
        entityId: world.prescriptionBId,
        idempotencyKey: `tenant-pharm-b:${world.runId}`,
        payload: {
          hospitalId: world.hospitalBId,
          branchId: world.branchB1Id,
          prescriptionId: world.prescriptionBId,
          patientId: world.patientBId,
          encounterId: world.encounterBId,
        },
      },
    });

    const outboxService = new DomainEventOutboxService(
      ctx.prisma as never,
      ctx.services!.jobService,
    );
    const processService = new PharmacyPrescriptionProcessService(
      ctx.prisma as never,
      outboxService,
    );
    const handler = new PharmacyPrescriptionProcessJobHandler(processService);

    await expect(
      handler.handle(
        {
          id: `job-x-${world.runId}`,
          hospitalId: world.hospitalAId,
          branchId: world.branchA1Id,
          type: JOB_TYPES.PHARMACY_PRESCRIPTION_PROCESS,
          payload: { outboxId: outboxB.id },
        } as never,
        { workerId: 'tenant-worker' },
      ),
    ).rejects.toBeInstanceOf(JobPermanentFailureError);

    await ctx.prisma!.domainEventOutbox.delete({ where: { id: outboxB.id } });
  });
});