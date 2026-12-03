import { RazorpayMerchantScope } from '@prisma/client';
import type { RazorpayMerchantResolver } from './razorpay-merchant.resolver';

export function createMockRazorpayMerchantResolver(): Pick<
  RazorpayMerchantResolver,
  'resolveForNewPayment' | 'resolveForPayment' | 'resolvePlatformMerchant'
> {
  const platform = {
    scope: RazorpayMerchantScope.PLATFORM,
    hospitalId: null,
    keyId: process.env.RAZORPAY_KEY_ID ?? 'rzp_test_platform',
    keySecret: process.env.RAZORPAY_KEY_SECRET ?? 'platform_secret',
    credentialId: null,
  };

  return {
    resolvePlatformMerchant: jest.fn().mockReturnValue(platform),
    resolveForNewPayment: jest.fn().mockResolvedValue(platform),
    resolveForPayment: jest.fn().mockResolvedValue(platform),
  };
}