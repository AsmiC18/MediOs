import { EmailDispatchRetryableError } from '../email-dispatch-retry.error';
import { PatientEmailRecipientService } from '../patient-email-recipient.service';
import { EmailNotificationAdapter } from './email-notification.adapter';

describe('EmailNotificationAdapter', () => {
  function createAdapter(
    send: jest.Mock,
    resolveEmail: jest.Mock,
  ) {
    const notificationService = {
      markFailed: jest.fn().mockResolvedValue(undefined),
      markDispatched: jest.fn().mockResolvedValue(undefined),
    };
    const patientEmailRecipient = {
      resolvePatientEmail: resolveEmail,
    } as unknown as PatientEmailRecipientService;
    const adapter = new EmailNotificationAdapter(
      notificationService as never,
      patientEmailRecipient,
      { send },
    );
    return { adapter, notificationService, send, resolveEmail };
  }

  const context = { jobId: 'j1', workerId: 'w1' };

  it('marks notification failed when hospital email unavailable (permanent)', async () => {
    const send = jest.fn(async () => ({
      outcome: 'unavailable',
      reason: 'hospital_email_not_configured',
    }));
    const { adapter, notificationService } = createAdapter(
      send,
      jest.fn(async () => 'patient@example.com'),
    );

    await adapter.dispatch(
      {
        id: 'n1',
        hospitalId: 'h1',
        patientId: 'p1',
        category: 'test',
        payload: { data: { emailSubject: 'S', emailBody: 'B' } },
      } as never,
      context,
    );

    expect(notificationService.markFailed).toHaveBeenCalledWith(
      'n1',
      'h1',
      'hospital_email_not_configured',
    );
  });

  it('resolves recipient from patient record and ignores payload emailTo', async () => {
    const resolveEmail = jest.fn(async () => 'db-patient@example.com');
    const send = jest.fn(async () => ({
      outcome: 'sent',
      providerMessageId: 'msg-1',
    }));
    const { adapter, notificationService } = createAdapter(send, resolveEmail);

    await adapter.dispatch(
      {
        id: 'n-top',
        hospitalId: 'h1',
        patientId: 'p1',
        category: 'appointment.booked',
        payload: {
          data: {
            emailTo: 'payload-trust-bad@evil.com',
            emailSubject: 'Hello',
            emailBody: 'Plain body',
          },
        },
      } as never,
      context,
    );

    expect(resolveEmail).toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith({
      to: 'db-patient@example.com',
      subject: 'Hello',
      bodyText: 'Plain body',
      hospitalId: 'h1',
      notificationId: 'n-top',
    });
    expect(notificationService.markDispatched).toHaveBeenCalledWith(
      'n-top',
      'h1',
    );
  });

  it('throws retryable error for transient provider failures', async () => {
    const send = jest.fn(async () => ({
      outcome: 'retryable',
      reason: 'resend_request_error',
    }));
    const { adapter } = createAdapter(
      send,
      jest.fn(async () => 'a@example.com'),
    );

    await expect(
      adapter.dispatch(
        {
          id: 'n-retry',
          hospitalId: 'h1',
          patientId: 'p1',
          category: 'cat',
          payload: { data: { emailSubject: 'S', emailBody: 'B' } },
        } as never,
        context,
      ),
    ).rejects.toBeInstanceOf(EmailDispatchRetryableError);
  });

  it('marks failed with email_missing_recipient when patient has no email', async () => {
    const send = jest.fn();
    const { adapter, notificationService } = createAdapter(
      send,
      jest.fn(async () => null),
    );

    await adapter.dispatch(
      {
        id: 'n-no-to',
        hospitalId: 'h1',
        patientId: 'p1',
        category: 'cat',
        payload: {
          source: 'domain_event_outbox',
          data: { emailSubject: 'S', emailBody: 'B' },
        },
      } as never,
      context,
    );

    expect(send).not.toHaveBeenCalled();
    expect(notificationService.markFailed).toHaveBeenCalledWith(
      'n-no-to',
      'h1',
      'email_missing_recipient',
    );
  });
});