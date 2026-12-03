import { RazorpayMerchantScope } from '@prisma/client';
import { RazorpayMerchantResolver } from './razorpay-merchant.resolver';
import { MerchantCredentialMissingError } from './razorpay-merchant.types';

describe('RazorpayMerchantResolver', () => {
  const fieldEncryption = {
    isConfigured: jest.fn().mockReturnValue(true),
    decrypt: jest.fn((v: string) => (v === 'bad' ? null : 'secret')),
  };

  beforeEach(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_platform';
    process.env.RAZORPAY_KEY_SECRET = 'platform_secret';
  });

  it('uses hospital credential when config is enabled', async () => {
    const prisma = {
      hospitalRazorpayConfig: {
        findUnique: jest.fn().mockResolvedValue({
          enabled: true,
          activeCredential: {
            id: 'cred-1',
            keyId: 'rzp_hosp',
            keySecretCiphertext: 'enc',
            status: 'ACTIVE',
          },
        }),
      },
    };
    const resolver = new RazorpayMerchantResolver(
      prisma as never,
      fieldEncryption as never,
    );
    const ctx = await resolver.resolveForNewPayment('h1');
    expect(ctx.scope).toBe(RazorpayMerchantScope.HOSPITAL);
    expect(ctx.keyId).toBe('rzp_hosp');
  });

  it('falls back to platform when hospital config disabled', async () => {
    const prisma = {
      hospitalRazorpayConfig: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const resolver = new RazorpayMerchantResolver(
      prisma as never,
      fieldEncryption as never,
    );
    const ctx = await resolver.resolveForNewPayment('h1');
    expect(ctx.scope).toBe(RazorpayMerchantScope.PLATFORM);
    expect(ctx.keyId).toBe('rzp_platform');
  });

  it('resolves refund merchant from payment snapshot, not active key', async () => {
    const prisma = {
      hospitalRazorpayCredential: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'retired',
            keyId: 'rzp_old',
            keySecretCiphertext: 'enc',
            credentialVersion: 1,
            status: 'RETIRED',
          },
        ]),
      },
    };
    const resolver = new RazorpayMerchantResolver(
      prisma as never,
      fieldEncryption as never,
    );
    const ctx = await resolver.resolveForPayment({
      hospitalId: 'h1',
      merchantScope: RazorpayMerchantScope.HOSPITAL,
      razorpayKeyId: 'rzp_old',
    } as never);
    expect(ctx.keyId).toBe('rzp_old');
    expect(prisma.hospitalRazorpayCredential.findMany).toHaveBeenCalled();
  });

  it('fails closed when retired credential secret is missing', async () => {
    fieldEncryption.decrypt.mockReturnValueOnce(null);
    const prisma = {
      hospitalRazorpayCredential: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'retired',
            keyId: 'rzp_old',
            keySecretCiphertext: 'bad',
            credentialVersion: 1,
          },
        ]),
      },
    };
    const resolver = new RazorpayMerchantResolver(
      prisma as never,
      fieldEncryption as never,
    );
    await expect(
      resolver.resolveForPayment({
        hospitalId: 'h1',
        merchantScope: RazorpayMerchantScope.HOSPITAL,
        razorpayKeyId: 'rzp_old',
      } as never),
    ).rejects.toBeInstanceOf(MerchantCredentialMissingError);
  });
});