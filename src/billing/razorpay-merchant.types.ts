import { RazorpayMerchantScope } from '@prisma/client';

export type RazorpayMerchantContext = {
  scope: RazorpayMerchantScope;
  hospitalId: string | null;
  keyId: string;
  keySecret: string;
  credentialId: string | null;
};

export class MerchantCredentialMissingError extends Error {
  readonly code = 'merchant_credential_missing';

  constructor(message = 'Razorpay merchant credential is missing or unreadable') {
    super(message);
    this.name = 'MerchantCredentialMissingError';
  }
}