import { PrismaClient } from '@prisma/client';
import { mkdtemp } from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { AuditService } from '../../audit/audit.service';
import { AuthSessionService } from '../../auth/auth-session.service';
import { AuditLogQueryService } from '../../audit/audit-log.service';
import { BillingService } from '../../billing/billing.service';
import { InvoiceSplitPayerService } from '../../billing/invoice-split-payer.service';
import { PaymentsService } from '../../billing/payments.service';
import { RefundsService } from '../../billing/refunds.service';
import { RazorpayService } from '../../billing/razorpay.service';
import { UnavailableDrugInteractionAdapter } from '../../clinical/adapters/unavailable-drug-interaction.adapter';
import { ClinicalAttachmentService } from '../../clinical/attachments/clinical-attachment.service';
import { LocalClinicalBlobStorageAdapter } from '../../clinical/attachments/storage/local-clinical-blob-storage.adapter';
import { ClinicalService } from '../../clinical/clinical.service';
import { ClinicalDrugService } from '../../clinical/drugs/clinical-drug.service';
import { ClinicalPrescriptionOutboxService } from '../../clinical/events/clinical-prescription-outbox.service';
import { Icd10Service } from '../../clinical/icd10/icd10.service';
import { ClinicalSafetyPolicyService } from '../../clinical/safety/clinical-safety-policy.service';
import { PrescriptionSafetyService } from '../../clinical/safety/prescription-safety.service';
import { JobService } from '../../jobs/job.service';
import { DomainEventOutboxService } from '../../notifications/domain-event-outbox.service';
import { NotificationEmailResendService } from '../../notifications/notification-email-resend.service';
import { PatientNotificationPreferenceService } from '../../notifications/patient-notification-preference.service';
import { StaffInAppNotificationService } from '../../notifications/staff-in-app-notification.service';
import { PATIENT_PRINCIPAL_TYPE, PatientPrincipal } from '../../portal/portal.types';
import { PortalBillingService } from '../../portal/portal-billing/portal-billing.service';
import { PortalPrincipalGuard } from '../../portal/portal-auth/guards/portal-principal.guard';
import { PortalPatientRecordsService } from '../../portal/portal-records/portal-patient-records.service';
import { PatientTimelineService } from '../../patients/patient-timeline.service';
import { PatientsService } from '../../patients/patients.service';
import { createNoopReportProjectionBillingHook } from '../../reports/report-projection.test-util';
import { createPassThroughReportProjectionService } from '../../reports/report-projection.test-util';
import { ReportsService } from '../../reports/reports.service';
import { AppointmentsService } from '../../scheduling/appointments/appointments.service';
import { ResourcesService } from '../../scheduling/resources/resources.service';
import { SchedulingPolicyService } from '../../scheduling/scheduling-policy.service';
import { IpdAdmissionService } from '../../ipd/ipd-admission.service';
import { SurgeryService } from '../../surgery/surgery.service';
import { UsersService } from '../../users/users.service';
import { DiagnosticsService } from '../../diagnostics/diagnostics.service';
import { isTestDatabaseRequired } from '../database-integration-test.util';
import {
  assertTenantTestDatabaseConfigured,
  connectIsolatedTenantDatabase,
  TenantTestDatabaseConfigError,
} from './isolated-tenant-database';
import {
  buildTenantIsolationWorld,
  destroyTenantIsolationWorld,
  TenantActor,
  TenantIsolationWorld,
} from './tenant-isolation-world';

export type TenantIsolationServices = {
  audit: AuditService;
  patients: PatientsService;
  timeline: PatientTimelineService;
  billing: BillingService;
  payments: PaymentsService;
  refunds: RefundsService;
  clinical: ClinicalService;
  attachments: ClinicalAttachmentService;
  appointments: AppointmentsService;
  resources: ResourcesService;
  portalBilling: PortalBillingService;
  portalRecords: PortalPatientRecordsService;
  portalPrincipalGuard: PortalPrincipalGuard;
  users: UsersService;
  staffInApp: StaffInAppNotificationService;
  notificationResend: NotificationEmailResendService;
  ipd: IpdAdmissionService;
  surgery: SurgeryService;
  auditQuery: AuditLogQueryService;
  reports: ReportsService;
  jobService: JobService;
};

export function staffUser(actor: TenantActor) {
  return {
    sub: actor.sub,
    hospitalId: actor.hospitalId,
    branchId: actor.branchId,
    roleId: actor.roleId,
    role: 'TENANT_TEST',
  };
}

export function patientPrincipal(
  world: TenantIsolationWorld,
  patient: 'A' | 'B',
): PatientPrincipal {
  const patientId = patient === 'A' ? world.patientAId : world.patientBId;
  const hospitalId = patient === 'A' ? world.hospitalAId : world.hospitalBId;
  const branchId = patient === 'A' ? world.branchA1Id : world.branchB1Id;
  return {
    principalType: PATIENT_PRINCIPAL_TYPE,
    patientId,
    hospitalId,
    branchId,
  };
}

function buildServices(prisma: PrismaClient): TenantIsolationServices {
  const audit = new AuditService(prisma as never);
  const jobService = new JobService(prisma as never);
  const outbox = new DomainEventOutboxService(prisma as never, jobService);
  const pref = new PatientNotificationPreferenceService(prisma as never);
  const patients = new PatientsService(prisma as never, audit, pref, {
    syncFromAtRiskEvaluation: jest.fn().mockResolvedValue(undefined),
  } as never);
  const timeline = new PatientTimelineService(prisma as never, audit);
  const billing = new BillingService(
    prisma as never,
    audit,
    createNoopReportProjectionBillingHook(),
  );
  const splitPayer = new InvoiceSplitPayerService(prisma as never, audit);
  const razorpayMock = {
    createPaymentLink: jest.fn().mockResolvedValue({
      providerPaymentLinkId: 'plink_tenant_test',
      paymentLinkUrl: 'https://rzp.io/i/tenant-test',
    }),
    createRefund: jest.fn(),
  };
  const merchantResolver = {
    resolveForNewPayment: jest.fn().mockResolvedValue({
      scope: 'PLATFORM',
      hospitalId: null,
      keyId: 'rzp_test',
      keySecret: 'secret',
      credentialId: null,
    }),
    resolveForPayment: jest.fn(),
  };
  const refunds = new RefundsService(
    prisma as never,
    audit,
    razorpayMock as unknown as RazorpayService,
    merchantResolver as never,
    splitPayer,
  );
  const payments = new PaymentsService(
    prisma as never,
    audit,
    razorpayMock as unknown as RazorpayService,
    merchantResolver as never,
    refunds,
    splitPayer,
  );
  const clinicalPrescriptionOutbox = new ClinicalPrescriptionOutboxService(outbox);
  const clinicalDrug = new ClinicalDrugService(prisma as never);
  const safetyPolicy = new ClinicalSafetyPolicyService(prisma as never);
  const prescriptionSafety = new PrescriptionSafetyService(
    prisma as never,
    clinicalDrug,
    safetyPolicy,
    new UnavailableDrugInteractionAdapter(),
  );
  const clinical = new ClinicalService(
    prisma as never,
    audit,
    prescriptionSafety,
    clinicalPrescriptionOutbox,
    new Icd10Service(prisma as never),
  );
  const blob = new LocalClinicalBlobStorageAdapter();
  const attachments = new ClinicalAttachmentService(prisma as never, audit, blob);
  const schedulingPolicy = new SchedulingPolicyService(prisma as never);
  const appointments = new AppointmentsService(
    prisma as never,
    audit,
    outbox,
    { enqueueNpsTriggerIfNewlyCompleted: jest.fn() } as never,
    schedulingPolicy,
  );
  const resources = new ResourcesService(prisma as never, audit);
  const portalBilling = new PortalBillingService(prisma as never, payments, audit);
  const diagnostics = new DiagnosticsService(
    prisma as never,
    audit,
    outbox,
    { enqueueDepartmentBilling: jest.fn() } as never,
  );
  const portalRecords = new PortalPatientRecordsService(
    timeline,
    clinical,
    diagnostics,
    prisma as never,
    audit,
  );
  const portalPrincipalGuard = new PortalPrincipalGuard(prisma as never);
  const authSessions = new AuthSessionService(prisma as never);
  const users = new UsersService(prisma as never, audit, authSessions);
  const staffInApp = new StaffInAppNotificationService(prisma as never);
  const notificationResend = new NotificationEmailResendService(
    prisma as never,
    jobService,
    audit,
  );
  const ipd = new IpdAdmissionService(prisma as never, audit);
  const surgery = new SurgeryService(
    prisma as never,
    audit,
    appointments,
    outbox,
  );
  const auditQuery = new AuditLogQueryService(prisma as never);
  const reports = new ReportsService(
    prisma as never,
    audit,
    createPassThroughReportProjectionService(),
  );

  return {
    audit,
    patients,
    timeline,
    billing,
    payments,
    refunds,
    clinical,
    attachments,
    appointments,
    resources,
    portalBilling,
    portalRecords,
    portalPrincipalGuard,
    users,
    staffInApp,
    notificationResend,
    ipd,
    surgery,
    auditQuery,
    reports,
    jobService,
  };
}

export type TenantIsolationContext = {
  prisma: PrismaClient | null;
  world: TenantIsolationWorld | null;
  services: TenantIsolationServices | null;
  dbAvailable: boolean;
  activeDatabaseName: string | null;
  connect: () => Promise<void>;
  teardown: () => Promise<void>;
  itIso: (name: string, fn: () => Promise<void>, timeoutMs?: number) => void;
};

const TENANT_DB_SKIP_MESSAGE =
  'Tenant-isolation tests skipped: set TENANT_TEST_DATABASE_URL to a PostgreSQL URL whose database name is medios_test.';

export function createTenantIsolationContext(): TenantIsolationContext {
  let handle: Awaited<ReturnType<typeof connectIsolatedTenantDatabase>> = null;
  let world: TenantIsolationWorld | null = null;
  let services: TenantIsolationServices | null = null;
  let dbAvailable = false;
  let storageRoot: string | null = null;

  const ctx: TenantIsolationContext = {
    prisma: null,
    world: null,
    services: null,
    dbAvailable: false,
    activeDatabaseName: null,
    connect: async () => {
      try {
        storageRoot = await mkdtemp(path.join(os.tmpdir(), 'medios-tenant-iso-'));
        process.env.CLINICAL_STORAGE_LOCAL_ROOT = storageRoot;
        process.env.CLINICAL_STORAGE_MAX_FILE_SIZE_BYTES = String(512 * 1024);
      } catch {
        dbAvailable = false;
        ctx.dbAvailable = false;
        return;
      }

      try {
        assertTenantTestDatabaseConfigured();
        handle = await connectIsolatedTenantDatabase();
      } catch (error) {
        if (error instanceof TenantTestDatabaseConfigError) {
          throw error;
        }
        if (isTestDatabaseRequired()) {
          throw error;
        }
        dbAvailable = false;
        ctx.dbAvailable = false;
        return;
      }

      if (!handle) {
        dbAvailable = false;
        ctx.dbAvailable = false;
        if (isTestDatabaseRequired()) {
          throw new TenantTestDatabaseConfigError(TENANT_DB_SKIP_MESSAGE);
        }
        return;
      }
      dbAvailable = true;
      ctx.dbAvailable = true;
      ctx.activeDatabaseName = handle.evidence.activeDatabaseName;
      ctx.prisma = handle.prisma;
      services = buildServices(handle.prisma);
      ctx.services = services;
      try {
        world = await buildTenantIsolationWorld(handle.prisma);
        ctx.world = world;
      } catch (error) {
        await handle.prisma.$disconnect().catch(() => undefined);
        handle = null;
        ctx.prisma = null;
        ctx.services = null;
        dbAvailable = false;
        ctx.dbAvailable = false;
        if (isTestDatabaseRequired()) {
          throw error;
        }
        return;
      }
    },
    teardown: async () => {
      if (handle && world) {
        try {
          await destroyTenantIsolationWorld(handle.prisma, world);
        } catch {
          // Best-effort fixture cleanup; disconnect even when FK ordering needs a follow-up pass.
        }
      }
      if (handle) {
        await handle.prisma.$disconnect();
      }
      if (storageRoot) {
        process.env.CLINICAL_STORAGE_LOCAL_ROOT = '';
      }
    },
    itIso: (name, fn, timeoutMs) => {
      const runner = async () => {
        if (!dbAvailable) {
          if (isTestDatabaseRequired()) {
            assertTenantTestDatabaseConfigured();
            throw new TenantTestDatabaseConfigError(TENANT_DB_SKIP_MESSAGE);
          }
          return;
        }
        await fn();
      };
      if (timeoutMs) {
        it(name, runner, timeoutMs);
      } else {
        it(name, runner);
      }
    },
  };

  return ctx;
}