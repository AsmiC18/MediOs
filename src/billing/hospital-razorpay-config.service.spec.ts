import { createHash } from 'crypto';
import { HospitalRazorpayConfigService } from './hospital-razorpay-config.service';

describe('HospitalRazorpayConfigService', () => {
  const fieldEncryption = {
    isConfigured: jest.fn().mockReturnValue(true),
    encrypt: jest.fn((v: string) => `enc:${v}`),
    decrypt: jest.fn((v: string) => v.replace(/^enc:/, '')),
  };

  function serviceWithPrisma(prisma: object) {
    return new HospitalRazorpayConfigService(
      prisma as never,
      fieldEncryption as never,
      { log: jest.fn() } as never,
    );
  }

  it('stores only a hash of the webhook route token', () => {
    const svc = serviceWithPrisma({});
    const raw = svc.generateRouteToken();
    const hash = svc.hashRouteToken(raw);
    expect(hash).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(hash).not.toContain(raw);
  });

  it('public DTO omits ciphertext and raw token fields', async () => {
    const hospitalId = 'h1';
    const prisma = {
      hospitalRazorpayConfig: {
        findUnique: jest.fn().mockResolvedValue({
          hospitalId,
          enabled: true,
          updatedAt: new Date(),
          activeCredential: {
            keyId: 'rzp_hosp',
            credentialVersion: 1,
            keySecretCiphertext: 'enc:secret',
            webhookSecretCiphertext: 'enc:wh',
          },
        }),
      },
    };
    const svc = serviceWithPrisma(prisma);
    const row = await svc.getForHospital(
      { sub: 'u1', hospitalId } as never,
      hospitalId,
    );
    expect(row).toMatchObject({
      keyId: 'rzp_hosp',
      hasKeySecret: true,
      hasWebhookSecret: true,
    });
    expect(row).not.toHaveProperty('webhookRouteToken');
    expect(row).not.toHaveProperty('keySecretCiphertext');
  });

  it('rejects cross-hospital access', async () => {
    const svc = serviceWithPrisma({});
    await expect(
      svc.getForHospital({ sub: 'u1', hospitalId: 'h1' } as never, 'h2'),
    ).rejects.toThrow('Access to this hospital is not permitted');
  });
});