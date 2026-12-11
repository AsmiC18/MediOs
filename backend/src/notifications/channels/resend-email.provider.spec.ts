const mockSend = jest.fn();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: (...args: unknown[]) => mockSend(...args) },
  })),
}));

import { Resend } from 'resend';
import { HospitalEmailConfigService } from '../../hospitals/hospital-email-config.service';
import { ResendEmailProviderAdapter } from './resend-email.provider';

describe('ResendEmailProviderAdapter', () => {
  const baseInput = {
    to: 'patient@example.com',
    subject: 'Test subject',
    bodyText: 'Hello',
    hospitalId: 'hospital-uuid-1',
    notificationId: 'notification-uuid-1',
  };

  const originalEnv = { ...process.env };

  function createAdapter(
    resolve: HospitalEmailConfigService['resolveResendSendConfig'],
  ) {
    const configService = { resolveResendSendConfig: resolve } as never;
    return new ResendEmailProviderAdapter(configService);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.RESEND_API_KEY = 're_test_key';
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('returns unavailable when hospital email is not configured', async () => {
    const adapter = createAdapter(async () => ({
      ready: false,
      reason: 'hospital_email_not_configured',
    }));

    const result = await adapter.send(baseInput);

    expect(result).toEqual({
      outcome: 'unavailable',
      reason: 'hospital_email_not_configured',
    });
    expect(Resend).not.toHaveBeenCalled();
  });

  it('isolates sender per hospital via config service', async () => {
    const adapter = createAdapter(async (hospitalId: string) => {
      if (hospitalId === 'hospital-a') {
        return {
          ready: true,
          from: 'Hospital A <a@example.com>',
          apiKey: 're_a',
        };
      }
      return {
        ready: true,
        from: 'Hospital B <b@example.com>',
        apiKey: 're_b',
      };
    });

    mockSend.mockResolvedValue({
      data: { id: 'msg-1' },
      error: null,
      headers: null,
    });

    await adapter.send({ ...baseInput, hospitalId: 'hospital-a' });
    await adapter.send({ ...baseInput, hospitalId: 'hospital-b' });

    expect(mockSend).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ from: 'Hospital A <a@example.com>' }),
    );
    expect(mockSend).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ from: 'Hospital B <b@example.com>' }),
    );
  });

  it('returns sent with provider message id on success', async () => {
    const adapter = createAdapter(async () => ({
      ready: true,
      from: 'MediOS <notify@example.com>',
      apiKey: 're_test_key',
    }));

    mockSend.mockResolvedValue({
      data: { id: 'msg_abc123' },
      error: null,
      headers: null,
    });

    const result = await adapter.send(baseInput);

    expect(result).toEqual({
      outcome: 'sent',
      providerMessageId: 'msg_abc123',
    });
  });

  it('returns failed with bounded reason when provider returns validation error', async () => {
    const adapter = createAdapter(async () => ({
      ready: true,
      from: 'MediOS <notify@example.com>',
      apiKey: 're_test_key',
    }));

    mockSend.mockResolvedValue({
      data: null,
      error: {
        name: 'validation_error',
        message: 'Detailed provider message',
        statusCode: 422,
      },
      headers: null,
    });

    const result = await adapter.send(baseInput);

    expect(result).toEqual({
      outcome: 'failed',
      reason: 'resend_validation_error',
    });
  });

  it('returns retryable when send throws', async () => {
    const adapter = createAdapter(async () => ({
      ready: true,
      from: 'MediOS <notify@example.com>',
      apiKey: 're_test_key',
    }));

    mockSend.mockRejectedValue(new Error('network down'));

    const result = await adapter.send(baseInput);

    expect(result).toEqual({
      outcome: 'retryable',
      reason: 'resend_request_error',
    });
  });
});