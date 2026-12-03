import {
  AppointmentStatus,
  ClinicalEncounterStatus,
  ClinicalEncounterType,
  Gender,
  InvoiceStatus,
  IpdAdmissionStatus,
  PaymentPayerType,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  PrismaClient,
  PrescriptionStatus,
  ResourceType,
  NotificationStatus,
  DomainEventOutboxStatus,
  PatientPortalAccountStatus,
  SurgeryRequestStatus,
  OpdQueueStatus,
} from '@prisma/client';
import { assignHospitalPlan, bootstrapPlanCatalogue } from '../../plans/plan-bootstrap.util';
import {
  ensurePermissionsForRole,
  ensurePermissionsSubset,
} from './tenant-permissions.util';

export type TenantActor = {
  sub: string;
  hospitalId: string;
  branchId: string | null;
  roleId: string;
};

export type TenantIsolationWorld = {
  runId: string;
  hospitalAId: string;
  hospitalBId: string;
  branchA1Id: string;
  branchA2Id: string;
  branchB1Id: string;
  adminA: TenantActor;
  staffA1: TenantActor;
  staffA2: TenantActor;
  adminB: TenantActor;
  patientAId: string;
  patientBId: string;
  patientA2Id: string;
  appointmentA1Id: string;
  appointmentA2Id: string;
  appointmentBId: string;
  encounterAId: string;
  encounterBId: string;
  prescriptionAId: string;
  prescriptionBId: string;
  attachmentAId: string;
  attachmentBId: string;
  invoiceAId: string;
  invoiceBId: string;
  paymentAId: string;
  paymentBId: string;
  notificationAId: string;
  notificationBId: string;
  ipdAdmissionAId: string;
  ipdAdmissionBId: string;
  surgeryRequestAId: string;
  surgeryRequestBId: string;
  resourceAId: string;
  resourceBId: string;
  auditLogBId: string;
  staffInAppNotificationBId: string;
  staffNoPermsA: TenantActor;
  staffPatientsReadOnlyA: TenantActor;
  staffReportsReadOnlyA: TenantActor;
  staffRolesReadOnlyA: TenantActor;
  staffHospitalsReadOnlyA: TenantActor;
  staffPlansReadOnlyA: TenantActor;
  staffUsersManageA: TenantActor;
  staffAuditExportA1: TenantActor;
  disposableRoleAId: string;
  queueEntryA1Id: string;
  queueEntryA2Id: string;
  queueEntryBId: string;
  starterHospitalId: string;
  starterBranchId: string;
  starterAdmin: TenantActor;
};

export async function buildTenantIsolationWorld(
  prisma: PrismaClient,
): Promise<TenantIsolationWorld> {
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { proId, starterId } = await bootstrapPlanCatalogue(prisma);

  const hospitalA = await prisma.hospital.create({
    data: {
      name: `Tenant A ${runId}`,
      code: `TIA-${runId}`,
      gstin: '36AABCU9603R1Z5',
      stateCode: '36',
    },
  });
  const hospitalB = await prisma.hospital.create({
    data: {
      name: `Tenant B ${runId}`,
      code: `TIB-${runId}`,
      gstin: '27AABCU9603R1Z5',
      stateCode: '27',
    },
  });
  await assignHospitalPlan(prisma, hospitalA.id, proId);
  await assignHospitalPlan(prisma, hospitalB.id, proId);

  const branchA1 = await prisma.branch.create({
    data: { hospitalId: hospitalA.id, name: 'A1', code: `TA1-${runId}` },
  });
  const branchA2 = await prisma.branch.create({
    data: { hospitalId: hospitalA.id, name: 'A2', code: `TA2-${runId}` },
  });
  const branchB1 = await prisma.branch.create({
    data: { hospitalId: hospitalB.id, name: 'B1', code: `TB1-${runId}` },
  });

  async function createStaff(
    hospitalId: string,
    branchId: string | null,
    emailPrefix: string,
  ): Promise<TenantActor> {
    const role = await prisma.role.create({
      data: { hospitalId, name: `TI-${emailPrefix}-${runId}` },
    });
    await ensurePermissionsForRole(prisma, role.id);
    const user = await prisma.user.create({
      data: {
        hospitalId,
        branchId,
        roleId: role.id,
        name: emailPrefix,
        email: `${emailPrefix}-${runId}@tenant-test.invalid`,
        passwordHash: 'hash',
      },
    });
    return { sub: user.id, hospitalId, branchId, roleId: role.id };
  }

  async function createStaffNoPermissions(
    hospitalId: string,
    branchId: string | null,
    emailPrefix: string,
  ): Promise<TenantActor> {
    const role = await prisma.role.create({
      data: { hospitalId, name: `TI-NO-${emailPrefix}-${runId}` },
    });
    const user = await prisma.user.create({
      data: {
        hospitalId,
        branchId,
        roleId: role.id,
        name: emailPrefix,
        email: `${emailPrefix}-noperm-${runId}@tenant-test.invalid`,
        passwordHash: 'hash',
      },
    });
    return { sub: user.id, hospitalId, branchId, roleId: role.id };
  }

  async function createStaffWithPermissionSubset(
    hospitalId: string,
    branchId: string | null,
    emailPrefix: string,
    permissionNames: readonly string[],
  ): Promise<TenantActor> {
    const role = await prisma.role.create({
      data: { hospitalId, name: `TI-SUB-${emailPrefix}-${runId}` },
    });
    await ensurePermissionsSubset(prisma, role.id, permissionNames);
    const user = await prisma.user.create({
      data: {
        hospitalId,
        branchId,
        roleId: role.id,
        name: emailPrefix,
        email: `${emailPrefix}-subset-${runId}@tenant-test.invalid`,
        passwordHash: 'hash',
      },
    });
    return { sub: user.id, hospitalId, branchId, roleId: role.id };
  }

  const adminA = await createStaff(hospitalA.id, null, 'admin-a');
  const staffA1 = await createStaff(hospitalA.id, branchA1.id, 'staff-a1');
  const staffA2 = await createStaff(hospitalA.id, branchA2.id, 'staff-a2');
  const adminB = await createStaff(hospitalB.id, null, 'admin-b');
  const staffNoPermsA = await createStaffNoPermissions(
    hospitalA.id,
    branchA1.id,
    'noperm-a1',
  );
  const staffPatientsReadOnlyA = await createStaffWithPermissionSubset(
    hospitalA.id,
    branchA1.id,
    'pat-read-a1',
    ['patients:read'],
  );
  const staffReportsReadOnlyA = await createStaffWithPermissionSubset(
    hospitalA.id,
    null,
    'reports-read-a',
    ['reports:read'],
  );
  const staffRolesReadOnlyA = await createStaffWithPermissionSubset(
    hospitalA.id,
    null,
    'roles-read-a',
    ['roles:read'],
  );
  const staffHospitalsReadOnlyA = await createStaffWithPermissionSubset(
    hospitalA.id,
    null,
    'hosp-read-a',
    ['hospitals:read', 'branches:read'],
  );
  const staffPlansReadOnlyA = await createStaffWithPermissionSubset(
    hospitalA.id,
    null,
    'plans-read-a',
    ['plans:read'],
  );
  const staffUsersManageA = await createStaffWithPermissionSubset(
    hospitalA.id,
    branchA1.id,
    'users-manage-a1',
    ['users:read', 'users:manage'],
  );
  const staffAuditExportA1 = await createStaffWithPermissionSubset(
    hospitalA.id,
    branchA1.id,
    'audit-export-a1',
    ['audit:read', 'audit:export'],
  );

  const disposableRoleA = await prisma.role.create({
    data: {
      hospitalId: hospitalA.id,
      name: `TI-DISPOSABLE-${runId}`,
      description: 'Phase 6 privilege escalation probe role',
    },
  });

  const starterHospital = await prisma.hospital.create({
    data: {
      name: `Tenant Starter ${runId}`,
      code: `TIS-${runId}`,
      gstin: '29AABCU9603R1Z5',
      stateCode: '29',
    },
  });
  await assignHospitalPlan(prisma, starterHospital.id, starterId);
  const starterBranch = await prisma.branch.create({
    data: {
      hospitalId: starterHospital.id,
      name: 'S1',
      code: `TS1-${runId}`,
    },
  });
  const starterAdmin = await createStaff(
    starterHospital.id,
    null,
    'starter-admin',
  );

  const patientA = await prisma.patient.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      firstName: 'Pat',
      lastName: 'A',
      phone: `9${runId.slice(-9)}1`,
      gender: Gender.FEMALE,
    },
  });
  const patientA2 = await prisma.patient.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA2.id,
      firstName: 'Pat',
      lastName: 'A2',
      phone: `9${runId.slice(-9)}2`,
      gender: Gender.FEMALE,
    },
  });
  const patientB = await prisma.patient.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      firstName: 'Pat',
      lastName: 'B',
      phone: `9${runId.slice(-9)}3`,
      gender: Gender.MALE,
    },
  });

  const now = new Date();
  const later = new Date(now.getTime() + 60 * 60 * 1000);

  const appointmentA1 = await prisma.appointment.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      patientId: patientA.id,
      startAt: now,
      endAt: later,
      status: AppointmentStatus.SCHEDULED,
    },
  });
  const appointmentA2 = await prisma.appointment.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA2.id,
      patientId: patientA2.id,
      startAt: now,
      endAt: later,
      status: AppointmentStatus.SCHEDULED,
    },
  });
  const appointmentB = await prisma.appointment.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      patientId: patientB.id,
      startAt: now,
      endAt: later,
      status: AppointmentStatus.SCHEDULED,
    },
  });

  const queueDate = new Date(now);
  queueDate.setUTCHours(0, 0, 0, 0);
  const tokenBase =
    400_000 + (Math.abs(runId.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 50_000);

  const queueA1 = await prisma.opdQueueEntry.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      appointmentId: appointmentA1.id,
      patientId: patientA.id,
      queueDate,
      tokenNumber: tokenBase + 1,
      status: OpdQueueStatus.WAITING,
    },
  });
  const queueA2 = await prisma.opdQueueEntry.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA2.id,
      appointmentId: appointmentA2.id,
      patientId: patientA2.id,
      queueDate,
      tokenNumber: tokenBase + 2,
      status: OpdQueueStatus.WAITING,
    },
  });
  const queueB = await prisma.opdQueueEntry.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      appointmentId: appointmentB.id,
      patientId: patientB.id,
      queueDate,
      tokenNumber: tokenBase + 3,
      status: OpdQueueStatus.WAITING,
    },
  });

  const encounterA = await prisma.clinicalEncounter.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      patientId: patientA.id,
      providerUserId: staffA1.sub,
      appointmentId: appointmentA1.id,
      encounterType: ClinicalEncounterType.OPD,
      status: ClinicalEncounterStatus.OPEN,
    },
  });
  const encounterB = await prisma.clinicalEncounter.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      patientId: patientB.id,
      providerUserId: adminB.sub,
      appointmentId: appointmentB.id,
      encounterType: ClinicalEncounterType.OPD,
      status: ClinicalEncounterStatus.OPEN,
    },
  });

  const prescriptionA = await prisma.prescription.create({
    data: {
      hospitalId: hospitalA.id,
      patientId: patientA.id,
      encounterId: encounterA.id,
      prescribedByUserId: staffA1.sub,
      status: PrescriptionStatus.ACTIVE,
    },
  });
  const prescriptionB = await prisma.prescription.create({
    data: {
      hospitalId: hospitalB.id,
      patientId: patientB.id,
      encounterId: encounterB.id,
      prescribedByUserId: adminB.sub,
      status: PrescriptionStatus.ACTIVE,
    },
  });

  const attachmentA = await prisma.clinicalAttachment.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      patientId: patientA.id,
      encounterId: encounterA.id,
      storageKey: `tenant-test/${runId}/a.bin`,
      originalFileName: 'a.pdf',
      contentType: 'application/pdf',
      sizeBytes: BigInt(10),
      checksumSha256: 'a'.repeat(64),
      uploadedByUserId: staffA1.sub,
    },
  });
  const attachmentB = await prisma.clinicalAttachment.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      patientId: patientB.id,
      encounterId: encounterB.id,
      storageKey: `tenant-test/${runId}/b.bin`,
      originalFileName: 'b.pdf',
      contentType: 'application/pdf',
      sizeBytes: BigInt(10),
      checksumSha256: 'b'.repeat(64),
      uploadedByUserId: adminB.sub,
    },
  });

  const decimal = (n: string) => new Prisma.Decimal(n);
  const invoiceA = await prisma.invoice.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      patientId: patientA.id,
      invoiceNumber: `TIA-INV-${runId}`,
      status: InvoiceStatus.ISSUED,
      subtotalAmount: decimal('100'),
      taxAmount: decimal('0'),
      totalAmount: decimal('100'),
      issuedAt: now,
    },
  });
  const invoiceB = await prisma.invoice.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      patientId: patientB.id,
      invoiceNumber: `TIB-INV-${runId}`,
      status: InvoiceStatus.ISSUED,
      subtotalAmount: decimal('200'),
      taxAmount: decimal('0'),
      totalAmount: decimal('200'),
      issuedAt: now,
    },
  });

  const paymentA = await prisma.payment.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      invoiceId: invoiceA.id,
      amount: decimal('50'),
      status: PaymentStatus.SUCCEEDED,
      payerType: PaymentPayerType.PATIENT,
      provider: PaymentProvider.MANUAL,
    },
  });
  const paymentB = await prisma.payment.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      invoiceId: invoiceB.id,
      amount: decimal('80'),
      status: PaymentStatus.SUCCEEDED,
      payerType: PaymentPayerType.PATIENT,
      provider: PaymentProvider.MANUAL,
    },
  });

  const outboxA = await prisma.domainEventOutbox.create({
    data: {
      hospitalId: hospitalA.id,
      eventType: 'tenant.test.email',
      entityType: 'TenantTest',
      entityId: `ent-a-${runId}`,
      idempotencyKey: `tenant-outbox-a:${runId}`,
      payload: { to: `pat-a-${runId}@example.com` },
      status: DomainEventOutboxStatus.PROCESSED,
    },
  });
  const outboxB = await prisma.domainEventOutbox.create({
    data: {
      hospitalId: hospitalB.id,
      eventType: 'tenant.test.email',
      entityType: 'TenantTest',
      entityId: `ent-b-${runId}`,
      idempotencyKey: `tenant-outbox-b:${runId}`,
      payload: { to: `pat-b-${runId}@example.com` },
      status: DomainEventOutboxStatus.PROCESSED,
    },
  });
  const notificationA = await prisma.notification.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      outboxId: outboxA.id,
      category: 'transactional',
      channel: 'EMAIL',
      templateKey: 'tenant.test',
      payload: { to: `pat-a-${runId}@example.com` },
      status: NotificationStatus.FAILED,
      idempotencyKey: `tenant-notif-a:${runId}`,
      lastError: 'forced-fail',
      failedAt: new Date(),
    },
  });
  const notificationB = await prisma.notification.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      outboxId: outboxB.id,
      category: 'transactional',
      channel: 'EMAIL',
      templateKey: 'tenant.test',
      payload: { to: `pat-b-${runId}@example.com` },
      status: NotificationStatus.FAILED,
      idempotencyKey: `tenant-notif-b:${runId}`,
      lastError: 'forced-fail',
      failedAt: new Date(),
    },
  });

  const ipdA = await prisma.ipdAdmission.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      patientId: patientA.id,
      admissionNumber: `TIA-IPD-${runId}`,
      status: IpdAdmissionStatus.ADMITTED,
      admissionDate: now,
    },
  });
  const ipdB = await prisma.ipdAdmission.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      patientId: patientB.id,
      admissionNumber: `TIB-IPD-${runId}`,
      status: IpdAdmissionStatus.ADMITTED,
      admissionDate: now,
    },
  });

  const surgeryA = await prisma.surgeryRequest.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      patientId: patientA.id,
      encounterId: encounterA.id,
      requestedByUserId: staffA1.sub,
      status: SurgeryRequestStatus.REQUESTED,
      procedureName: 'Proc A',
    },
  });
  const surgeryB = await prisma.surgeryRequest.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      patientId: patientB.id,
      encounterId: encounterB.id,
      requestedByUserId: adminB.sub,
      status: SurgeryRequestStatus.REQUESTED,
      procedureName: 'Proc B',
    },
  });

  const resourceA = await prisma.resource.create({
    data: {
      hospitalId: hospitalA.id,
      branchId: branchA1.id,
      name: `Res-A-${runId}`,
      type: ResourceType.ROOM,
    },
  });
  const resourceB = await prisma.resource.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      name: `Res-B-${runId}`,
      type: ResourceType.ROOM,
    },
  });

  const auditLogB = await prisma.auditLog.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      action: 'TENANT_TEST_B',
      entity: 'Hospital',
      entityId: hospitalB.id,
    },
  });

  await prisma.patientFieldHistory.create({
    data: {
      hospitalId: hospitalA.id,
      patientId: patientA.id,
      fieldName: 'phone',
      newValue: patientA.phone,
      changedByUserId: staffA1.sub,
    },
  });
  await prisma.patientFieldHistory.create({
    data: {
      hospitalId: hospitalB.id,
      patientId: patientB.id,
      fieldName: 'phone',
      newValue: patientB.phone,
      changedByUserId: adminB.sub,
    },
  });

  await prisma.patientPortalAccount.create({
    data: {
      patientId: patientA.id,
      hospitalId: hospitalA.id,
      passwordHash: '$2b$12$tenantportalhash00000000000',
      status: PatientPortalAccountStatus.ACTIVE,
      activatedAt: new Date(),
    },
  });
  await prisma.patientPortalAccount.create({
    data: {
      patientId: patientB.id,
      hospitalId: hospitalB.id,
      passwordHash: '$2b$12$tenantportalhash00000000000',
      status: PatientPortalAccountStatus.ACTIVE,
      activatedAt: new Date(),
    },
  });

  const staffInAppB = await prisma.staffInAppNotification.create({
    data: {
      hospitalId: hospitalB.id,
      branchId: branchB1.id,
      userId: adminB.sub,
      category: 'tenant-test',
      title: 'B only',
      body: 'Hospital B notification',
    },
  });

  return {
    runId,
    hospitalAId: hospitalA.id,
    hospitalBId: hospitalB.id,
    branchA1Id: branchA1.id,
    branchA2Id: branchA2.id,
    branchB1Id: branchB1.id,
    adminA,
    staffA1,
    staffA2,
    adminB,
    patientAId: patientA.id,
    patientBId: patientB.id,
    patientA2Id: patientA2.id,
    appointmentA1Id: appointmentA1.id,
    appointmentA2Id: appointmentA2.id,
    appointmentBId: appointmentB.id,
    encounterAId: encounterA.id,
    encounterBId: encounterB.id,
    prescriptionAId: prescriptionA.id,
    prescriptionBId: prescriptionB.id,
    attachmentAId: attachmentA.id,
    attachmentBId: attachmentB.id,
    invoiceAId: invoiceA.id,
    invoiceBId: invoiceB.id,
    paymentAId: paymentA.id,
    paymentBId: paymentB.id,
    notificationAId: notificationA.id,
    notificationBId: notificationB.id,
    ipdAdmissionAId: ipdA.id,
    ipdAdmissionBId: ipdB.id,
    surgeryRequestAId: surgeryA.id,
    surgeryRequestBId: surgeryB.id,
    resourceAId: resourceA.id,
    resourceBId: resourceB.id,
    auditLogBId: auditLogB.id,
    staffInAppNotificationBId: staffInAppB.id,
    staffNoPermsA,
    staffPatientsReadOnlyA,
    staffReportsReadOnlyA,
    staffRolesReadOnlyA,
    staffHospitalsReadOnlyA,
    staffPlansReadOnlyA,
    staffUsersManageA,
    staffAuditExportA1,
    disposableRoleAId: disposableRoleA.id,
    queueEntryA1Id: queueA1.id,
    queueEntryA2Id: queueA2.id,
    queueEntryBId: queueB.id,
    starterHospitalId: starterHospital.id,
    starterBranchId: starterBranch.id,
    starterAdmin,
  };
}

export async function destroyTenantIsolationWorld(
  prisma: PrismaClient,
  world: TenantIsolationWorld,
): Promise<void> {
  const hospitalIds = [
    world.hospitalAId,
    world.hospitalBId,
    world.starterHospitalId,
  ];
  await prisma.opdQueueEntry.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.staffInAppNotification.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.patientPortalAccount.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.patientFieldHistory.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.auditLog.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.notification.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.domainEventOutbox.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.payment.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.invoice.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.clinicalAttachment.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.job.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.pharmacyPrescriptionWorkItem.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.diagnosticOrderItem.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.diagnosticOrder.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.surgeryRequest.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.prescription.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.clinicalEncounter.deleteMany({
    where: { hospitalId: { in: hospitalIds } },
  });
  await prisma.appointment.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.ipdAdmission.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.resource.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.patient.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.rolePermission.deleteMany({
    where: { role: { hospitalId: { in: hospitalIds } } },
  });
  await prisma.user.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.role.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.hospitalPlan.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.branch.deleteMany({ where: { hospitalId: { in: hospitalIds } } });
  await prisma.hospital.deleteMany({ where: { id: { in: hospitalIds } } });
}