import { PrismaClient } from '@prisma/client';
import { JobService } from '../jobs/job.service';
import {
  EmailNotificationAdapter,
  EmailProviderAdapter,
} from './channels/email-notification.adapter';
import { InAppNotificationAdapter } from './channels/in-app-notification.adapter';
import { DomainEventOutboxService } from './domain-event-outbox.service';
import { NotificationDispatchJobHandler } from './notification-dispatch.job-handler';
import { NotificationPolicyService } from './notification-policy.service';
import { NotificationService } from './notification.service';
import { PatientEmailRecipientService } from './patient-email-recipient.service';
import { PatientNotificationPreferenceService } from './patient-notification-preference.service';

export function createTestChannelAdapters(
  notificationService: NotificationService,
  prisma: PrismaClient,
  emailProvider?: EmailProviderAdapter,
) {
  const staffInAppService = {
    createForStaffUser: jest.fn().mockResolvedValue(undefined),
  };
  const inAppAdapter = new InAppNotificationAdapter(
    staffInAppService as never,
    notificationService,
  );
  const patientEmailRecipient = new PatientEmailRecipientService(prisma as never);
  const emailAdapter = new EmailNotificationAdapter(
    notificationService,
    patientEmailRecipient,
    emailProvider ?? {
      send: async () => ({ outcome: 'unavailable', reason: 'test' }),
    },
  );
  return { inAppAdapter, emailAdapter, patientEmailRecipient };
}

export function instantiateNotificationDispatchJobHandler(input: {
  prisma: PrismaClient;
  outboxService: DomainEventOutboxService;
  notificationService: NotificationService;
  policyService: NotificationPolicyService;
  inAppAdapter?: InAppNotificationAdapter;
  emailAdapter?: EmailNotificationAdapter;
  emailProvider?: EmailProviderAdapter;
}): NotificationDispatchJobHandler {
  const { inAppAdapter, emailAdapter } = createTestChannelAdapters(
    input.notificationService,
    input.prisma,
    input.emailProvider,
  );
  const staffDomainEventInAppRouter = {
    routeFromOutbox: jest.fn().mockResolvedValue(0),
  };

  return new NotificationDispatchJobHandler(
    input.prisma as never,
    input.outboxService,
    input.notificationService,
    input.inAppAdapter ?? inAppAdapter,
    input.emailAdapter ?? emailAdapter,
    input.policyService,
    staffDomainEventInAppRouter as never,
  );
}

export type NotificationDispatchHandlerTestStack = {
  prisma: PrismaClient;
  jobService: JobService;
  outboxService: DomainEventOutboxService;
  notificationService: NotificationService;
  preferenceService: PatientNotificationPreferenceService;
  policyService: NotificationPolicyService;
  handler: NotificationDispatchJobHandler;
};

export function createNotificationDispatchHandlerTestStack(
  prisma: PrismaClient,
  emailProvider?: EmailProviderAdapter,
): NotificationDispatchHandlerTestStack {
  const jobService = new JobService(prisma as never);
  const outboxService = new DomainEventOutboxService(prisma as never, jobService);
  const notificationService = new NotificationService(prisma as never);
  const preferenceService = new PatientNotificationPreferenceService(
    prisma as never,
  );
  const policyService = new NotificationPolicyService(
    prisma as never,
    preferenceService,
  );
  const handler = instantiateNotificationDispatchJobHandler({
    prisma,
    outboxService,
    notificationService,
    policyService,
    emailProvider,
  });

  return {
    prisma,
    jobService,
    outboxService,
    notificationService,
    preferenceService,
    policyService,
    handler,
  };
}
