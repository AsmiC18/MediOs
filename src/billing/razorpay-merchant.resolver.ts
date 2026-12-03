import { BadRequestException, Injectable } from '@nestjs/common';
import {
  HospitalRazorpayCredentialStatus,
  Payment,
  RazorpayMerchantScope,
} from '@prisma/client';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  MerchantCredentialMissingError,
  RazorpayMerchantContext,
} from './razorpay-merchant.types';

@Injectable()
export class RazorpayMerchantResolver {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fieldEncryption: FieldEncryptionService,
  ) {}

  resolvePlatformMerchant(): RazorpayMerchantContext {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      throw new BadRequestException('Razorpay is not configured');
    }

    return {
      scope: RazorpayMerchantScope.PLATFORM,
      hospitalId: null,
      keyId,
      keySecret,
      credentialId: null,
    };
  }

  async resolveForNewPayment(hospitalId: string): Promise<RazorpayMerchantContext> {
    const config = await this.prisma.hospitalRazorpayConfig.findUnique({
      where: { hospitalId },
      include: {
        activeCredential: true,
      },
    });

    if (
      config?.enabled &&
      config.activeCredential &&
      config.activeCredential.status === HospitalRazorpayCredentialStatus.ACTIVE
    ) {
      return this.credentialToContext(hospitalId, config.activeCredential);
    }

    return this.resolvePlatformMerchant();
  }

  async resolveForPayment(payment: Payment): Promise<RazorpayMerchantContext> {
    if (
      !payment.merchantScope ||
      payment.merchantScope === RazorpayMerchantScope.PLATFORM
    ) {
      return this.resolvePlatformMerchant();
    }

    if (!payment.razorpayKeyId) {
      throw new MerchantCredentialMissingError();
    }

    return this.resolveHospitalCredentialByKeyId(
      payment.hospitalId,
      payment.razorpayKeyId,
    );
  }

  private async resolveHospitalCredentialByKeyId(
    hospitalId: string,
    keyId: string,
  ): Promise<RazorpayMerchantContext> {
    const credentials = await this.prisma.hospitalRazorpayCredential.findMany({
      where: { hospitalId, keyId },
      orderBy: { credentialVersion: 'desc' },
    });

    for (const row of credentials) {
      const keySecret = this.decryptRequired(row.keySecretCiphertext);
      if (keySecret) {
        return {
          scope: RazorpayMerchantScope.HOSPITAL,
          hospitalId,
          keyId: row.keyId,
          keySecret,
          credentialId: row.id,
        };
      }
    }

    throw new MerchantCredentialMissingError();
  }

  private credentialToContext(
    hospitalId: string,
    credential: {
      id: string;
      keyId: string;
      keySecretCiphertext: string;
    },
  ): RazorpayMerchantContext {
    const keySecret = this.decryptRequired(credential.keySecretCiphertext);
    if (!keySecret) {
      throw new MerchantCredentialMissingError();
    }

    return {
      scope: RazorpayMerchantScope.HOSPITAL,
      hospitalId,
      keyId: credential.keyId,
      keySecret,
      credentialId: credential.id,
    };
  }

  private decryptRequired(ciphertext: string): string | null {
    if (!this.fieldEncryption.isConfigured()) {
      return null;
    }
    const value = this.fieldEncryption.decrypt(ciphertext);
    return value?.trim() ? value : null;
  }
}