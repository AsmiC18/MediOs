import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { HospitalEmailConfigService } from './hospital-email-config.service';

describe('HospitalEmailConfigService', () => {
  const hospitalA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const hospitalB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function mockPrisma(rows: Record<string, unknown>) {
    return {
      hospital: {
        findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
          rows[where.id] ? { id: where.id } : null,
        ),
      },
      hospitalEmailConfig: {
        findUnique: jest.fn(async ({ where }: { where: { hospitalId: string } }) =>
          rows[`config:${where.hospitalId}`] ?? null,
        ),
        findFirst: jest.fn(async ({ where }: { where: { hospitalId: string } }) =>
          rows[`config:${where.hospitalId}`] ?? null,
        ),
        upsert: jest.fn(),
      },
    };
  }

  it('resolveResendSendConfig never crosses hospitals', async () => {
    process.env.FIELD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');

    const rowA = {
      id: 'cfg-a',
      hospitalId: hospitalA,
      fromName: 'A Clinic',
      fromEmail: 'notify-a@example.com',
      resendApiKeyCiphertext: null,
      enabled: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const rowB = {
      ...rowA,
      id: 'cfg-b',
      hospitalId: hospitalB,
      fromName: 'B Clinic',
      fromEmail: 'notify-b@example.com',
    };

    const prisma = mockPrisma({
      [`config:${hospitalA}`]: rowA,
      [`config:${hospitalB}`]: rowB,
    });

    process.env.RESEND_API_KEY = 'platform_key';
    const service = new HospitalEmailConfigService(
      prisma as never,
      new FieldEncryptionService(),
      { log: jest.fn() } as never,
    );

    const a = await service.resolveResendSendConfig(hospitalA);
    const b = await service.resolveResendSendConfig(hospitalB);

    expect(a).toEqual({
      ready: true,
      from: 'A Clinic <notify-a@example.com>',
      apiKey: 'platform_key',
    });
    expect(b).toEqual({
      ready: true,
      from: 'B Clinic <notify-b@example.com>',
      apiKey: 'platform_key',
    });
  });

  it('returns hospital_email_not_configured when disabled', async () => {
    const prisma = mockPrisma({
      [`config:${hospitalA}`]: {
        id: 'cfg-a',
        hospitalId: hospitalA,
        fromName: 'A',
        fromEmail: 'a@example.com',
        enabled: false,
        resendApiKeyCiphertext: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    const service = new HospitalEmailConfigService(
      prisma as never,
      new FieldEncryptionService(),
      { log: jest.fn() } as never,
    );

    const result = await service.resolveResendSendConfig(hospitalA);
    expect(result).toEqual({
      ready: false,
      reason: 'hospital_email_not_configured',
    });
  });

  it('stores encrypted API key without returning it in public DTO', async () => {
    process.env.FIELD_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');

    const upserted = {
      id: 'cfg-1',
      hospitalId: hospitalA,
      fromName: 'Clinic',
      fromEmail: 'from@example.com',
      enabled: true,
      resendApiKeyCiphertext: 'v1:abc',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const prisma = mockPrisma({});
    (prisma.hospitalEmailConfig.upsert as jest.Mock).mockResolvedValue(upserted);
    (prisma.hospital.findUnique as jest.Mock).mockResolvedValue({ id: hospitalA });

    const fieldEncryption = new FieldEncryptionService();
    const encryptSpy = jest.spyOn(fieldEncryption, 'encrypt');

    const service = new HospitalEmailConfigService(
      prisma as never,
      fieldEncryption,
      { log: jest.fn() } as never,
    );

    const user = { sub: 'u1', hospitalId: hospitalA, branchId: null };
    const publicView = await service.upsertForHospital(user, hospitalA, {
      fromName: 'Clinic',
      fromEmail: 'from@example.com',
      enabled: true,
      resendApiKey: 're_secret_hospital',
    });

    expect(encryptSpy).toHaveBeenCalledWith('re_secret_hospital');
    expect(publicView.hasHospitalResendApiKey).toBe(true);
    expect(publicView).not.toHaveProperty('resendApiKey');
    expect(publicView).not.toHaveProperty('resendApiKeyCiphertext');
  });
});