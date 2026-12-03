import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  HospitalRazorpayCredentialStatus,
  Prisma,
} from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { TenantAdminUser } from '../hospitals/hospitals.service';
import { UpsertHospitalRazorpayConfigDto } from './dto/upsert-hospital-razorpay-config.dto';
import {
  buildHospitalRazorpayWebhookUrl,
  HOSPITAL_RAZORPAY_ROUTE_TOKEN_BYTES,
  HOSPITAL_RAZORPAY_WEBHOOK_SECRET_RETENTION_MS,
} from './hospital-razorpay-config.constants';
import { verifyRazorpayWebhookSignature } from './utils/webhook-signature.util';

export type HospitalRazorpayConfigPublic = {
  hospitalId: string;
  enabled: boolean;
  keyId: string | null;
  credentialVersion: number | null;
  hasKeySecret: boolean;
  hasWebhookSecret: boolean;
  updatedAt: Date | null;
};

export type HospitalRazorpayConfigUpsertResult = HospitalRazorpayConfigPublic & {
  webhookUrl?: string;
  webhookRouteToken?: string;
};

const HOSPITAL_RAZORPAY_CONFIG_UPDATED = 'hospitals:razorpay_config:updated';

@Injectable()
export class HospitalRazorpayConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fieldEncryption: FieldEncryptionService,
    private readonly auditService: AuditService,
  ) {}

  private assertHospitalAccess(user: TenantAdminUser, hospitalId: string): void {
    if (hospitalId !== user.hospitalId) {
      throw new ForbiddenException('Access to this hospital is not permitted');
    }
  }

  hashRouteToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  generateRouteToken(): string {
    return randomBytes(HOSPITAL_RAZORPAY_ROUTE_TOKEN_BYTES).toString('base64url');
  }

  async resolveHospitalIdByRouteToken(
    routeToken: string,
  ): Promise<string | null> {
    const hash = this.hashRouteToken(routeToken);
    const now = new Date();

    const config = await this.prisma.hospitalRazorpayConfig.findFirst({
      where: {
        OR: [
          { webhookRouteTokenHash: hash },
          {
            previousWebhookRouteTokenHash: hash,
            previousWebhookRouteTokenRetiresAt: { gt: now },
          },
        ],
      },
      select: { hospitalId: true },
    });

    return config?.hospitalId ?? null;
  }

  async verifyHospitalWebhookSignature(
    hospitalId: string,
    rawBody: Buffer,
    signature: string | undefined,
  ): Promise<boolean> {
    const config = await this.prisma.hospitalRazorpayConfig.findUnique({
      where: { hospitalId },
      include: { activeCredential: true },
    });

    if (!config?.activeCredential) {
      return false;
    }

    const credential = config.activeCredential;
    const secrets = this.collectWebhookSecrets(credential);

    for (const secret of secrets) {
      if (verifyRazorpayWebhookSignature(rawBody, signature, secret)) {
        return true;
      }
    }

    return false;
  }

  private collectWebhookSecrets(credential: {
    webhookSecretCiphertext: string;
    previousWebhookSecretCiphertext: string | null;
    previousWebhookSecretRetiresAt: Date | null;
  }): string[] {
    const secrets: string[] = [];
    const current = this.decryptSecret(credential.webhookSecretCiphertext);
    if (current) {
      secrets.push(current);
    }

    if (
      credential.previousWebhookSecretCiphertext &&
      credential.previousWebhookSecretRetiresAt &&
      credential.previousWebhookSecretRetiresAt > new Date()
    ) {
      const previous = this.decryptSecret(
        credential.previousWebhookSecretCiphertext,
      );
      if (previous) {
        secrets.push(previous);
      }
    }

    return secrets;
  }

  private decryptSecret(ciphertext: string): string | null {
    if (!this.fieldEncryption.isConfigured()) {
      return null;
    }
    const value = this.fieldEncryption.decrypt(ciphertext);
    return value?.trim() ? value : null;
  }

  private encryptSecret(value: string, label: string): string {
    if (!this.fieldEncryption.isConfigured()) {
      throw new BadRequestException(
        `FIELD_ENCRYPTION_KEY is required to store hospital Razorpay ${label}`,
      );
    }
    const ciphertext = this.fieldEncryption.encrypt(value.trim());
    if (!ciphertext) {
      throw new BadRequestException(`Failed to encrypt hospital Razorpay ${label}`);
    }
    return ciphertext;
  }

  private toPublic(
    config: Prisma.HospitalRazorpayConfigGetPayload<{
      include: { activeCredential: true };
    }> | null,
  ): HospitalRazorpayConfigPublic {
    if (!config) {
      return {
        hospitalId: '',
        enabled: false,
        keyId: null,
        credentialVersion: null,
        hasKeySecret: false,
        hasWebhookSecret: false,
        updatedAt: null,
      };
    }

    const active = config.activeCredential;
    return {
      hospitalId: config.hospitalId,
      enabled: config.enabled,
      keyId: active?.keyId ?? null,
      credentialVersion: active?.credentialVersion ?? null,
      hasKeySecret: !!active?.keySecretCiphertext,
      hasWebhookSecret: !!active?.webhookSecretCiphertext,
      updatedAt: config.updatedAt,
    };
  }

  async getForHospital(
    user: TenantAdminUser,
    hospitalId: string,
  ): Promise<HospitalRazorpayConfigPublic | null> {
    this.assertHospitalAccess(user, hospitalId);

    const row = await this.prisma.hospitalRazorpayConfig.findUnique({
      where: { hospitalId },
      include: { activeCredential: true },
    });

    if (!row) {
      return null;
    }

    return this.toPublic(row);
  }

  async upsertForHospital(
    user: TenantAdminUser,
    hospitalId: string,
    dto: UpsertHospitalRazorpayConfigDto,
  ): Promise<HospitalRazorpayConfigUpsertResult> {
    this.assertHospitalAccess(user, hospitalId);

    const hospital = await this.prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { id: true },
    });
    if (!hospital) {
      throw new NotFoundException('Hospital not found');
    }

    const keyId = dto.keyId.trim();
    if (!keyId) {
      throw new BadRequestException('keyId is required');
    }

    const existing = await this.prisma.hospitalRazorpayConfig.findUnique({
      where: { hospitalId },
      include: { activeCredential: true },
    });

    const keySecretProvided =
      dto.keySecret !== undefined && dto.keySecret.trim().length > 0;
    const webhookSecretProvided =
      dto.webhookSecret !== undefined && dto.webhookSecret.trim().length > 0;

    if (!existing) {
      if (!keySecretProvided || !webhookSecretProvided) {
        throw new BadRequestException(
          'keySecret and webhookSecret are required for the initial Razorpay configuration',
        );
      }

      const rawRouteToken = this.generateRouteToken();
      const routeHash = this.hashRouteToken(rawRouteToken);

      const result = await this.prisma.$transaction(async (tx) => {
        const config = await tx.hospitalRazorpayConfig.create({
          data: {
            hospitalId,
            enabled: dto.enabled,
            webhookRouteTokenHash: routeHash,
          },
        });

        const credential = await tx.hospitalRazorpayCredential.create({
          data: {
            hospitalId,
            keyId,
            keySecretCiphertext: this.encryptSecret(dto.keySecret!, 'key secret'),
            webhookSecretCiphertext: this.encryptSecret(
              dto.webhookSecret!,
              'webhook secret',
            ),
            credentialVersion: 1,
            status: HospitalRazorpayCredentialStatus.ACTIVE,
          },
        });

        const updated = await tx.hospitalRazorpayConfig.update({
          where: { id: config.id },
          data: { activeCredentialId: credential.id },
          include: { activeCredential: true },
        });

        return { updated, rawRouteToken };
      });

      await this.auditConfigUpdated(user, hospitalId, result.updated);

      return {
        ...this.toPublic(result.updated),
        webhookRouteToken: result.rawRouteToken,
        webhookUrl: buildHospitalRazorpayWebhookUrl(result.rawRouteToken),
      };
    }

    const active = existing.activeCredential;
    const keyIdChanged = active && active.keyId !== keyId;

    if (keyIdChanged && !keySecretProvided) {
      throw new BadRequestException(
        'keySecret is required when changing keyId to a new Razorpay account',
      );
    }

    if (!active && (keySecretProvided || webhookSecretProvided)) {
      if (!keySecretProvided || !webhookSecretProvided) {
        throw new BadRequestException(
          'keySecret and webhookSecret are both required when adding credentials',
        );
      }
    }

    if (keySecretProvided && !webhookSecretProvided && !active) {
      throw new BadRequestException('webhookSecret is required with keySecret');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let activeCredential = active;

      if (keySecretProvided) {
        const nextVersion =
          (await tx.hospitalRazorpayCredential.aggregate({
            where: { hospitalId },
            _max: { credentialVersion: true },
          }))._max.credentialVersion ?? 0;

        const webhookPlain =
          webhookSecretProvided && dto.webhookSecret
            ? dto.webhookSecret.trim()
            : active
              ? this.decryptSecret(active.webhookSecretCiphertext)
              : null;

        if (!webhookPlain) {
          throw new BadRequestException('webhookSecret is required');
        }

        const retireAt = new Date(
          Date.now() + HOSPITAL_RAZORPAY_WEBHOOK_SECRET_RETENTION_MS,
        );

        const newCredentialData: Prisma.HospitalRazorpayCredentialCreateInput = {
          hospital: { connect: { id: hospitalId } },
          config: { connect: { hospitalId } },
          keyId,
          keySecretCiphertext: this.encryptSecret(dto.keySecret!, 'key secret'),
          webhookSecretCiphertext: this.encryptSecret(
            webhookPlain,
            'webhook secret',
          ),
          credentialVersion: nextVersion + 1,
          status: HospitalRazorpayCredentialStatus.ACTIVE,
          rotatedAt: new Date(),
          rotatedByUserId: user.sub,
        };

        if (active && active.keyId === keyId) {
          newCredentialData.previousWebhookSecretCiphertext =
            active.webhookSecretCiphertext;
          newCredentialData.previousWebhookSecretRetiresAt = retireAt;
        }

        const newCredential = await tx.hospitalRazorpayCredential.create({
          data: newCredentialData,
        });

        if (active) {
          await tx.hospitalRazorpayCredential.update({
            where: { id: active.id },
            data: {
              status: HospitalRazorpayCredentialStatus.RETIRED,
              rotatedAt: new Date(),
              rotatedByUserId: user.sub,
            },
          });
        }

        activeCredential = newCredential;
        await tx.hospitalRazorpayConfig.update({
          where: { hospitalId },
          data: { activeCredentialId: newCredential.id },
        });
      } else if (webhookSecretProvided && active) {
        const retireAt = new Date(
          Date.now() + HOSPITAL_RAZORPAY_WEBHOOK_SECRET_RETENTION_MS,
        );
        activeCredential = await tx.hospitalRazorpayCredential.update({
          where: { id: active.id },
          data: {
            previousWebhookSecretCiphertext: active.webhookSecretCiphertext,
            previousWebhookSecretRetiresAt: retireAt,
            webhookSecretCiphertext: this.encryptSecret(
              dto.webhookSecret!,
              'webhook secret',
            ),
          },
        });
      }

      const updated = await tx.hospitalRazorpayConfig.update({
        where: { hospitalId },
        data: { enabled: dto.enabled },
        include: { activeCredential: true },
      });

      return { updated, rawRouteToken: null as string | null };
    });

    await this.auditConfigUpdated(user, hospitalId, result.updated);

    return this.toPublic(result.updated);
  }

  async rotateWebhookRouteToken(
    user: TenantAdminUser,
    hospitalId: string,
  ): Promise<{ webhookUrl: string; webhookRouteToken: string }> {
    this.assertHospitalAccess(user, hospitalId);

    const config = await this.prisma.hospitalRazorpayConfig.findUnique({
      where: { hospitalId },
    });
    if (!config) {
      throw new NotFoundException('Hospital Razorpay config not found');
    }

    const rawRouteToken = this.generateRouteToken();
    const routeHash = this.hashRouteToken(rawRouteToken);
    const retireAt = new Date(
      Date.now() + HOSPITAL_RAZORPAY_WEBHOOK_SECRET_RETENTION_MS,
    );

    await this.prisma.hospitalRazorpayConfig.update({
      where: { hospitalId },
      data: {
        previousWebhookRouteTokenHash: config.webhookRouteTokenHash,
        previousWebhookRouteTokenRetiresAt: retireAt,
        webhookRouteTokenHash: routeHash,
      },
    });

    await this.auditService.log({
      action: HOSPITAL_RAZORPAY_CONFIG_UPDATED,
      entity: 'HospitalRazorpayConfig',
      entityId: config.id,
      hospitalId,
      userId: user.sub,
      metadata: {
        rotatedWebhookRouteToken: true,
      },
    });

    return {
      webhookRouteToken: rawRouteToken,
      webhookUrl: buildHospitalRazorpayWebhookUrl(rawRouteToken),
    };
  }

  private async auditConfigUpdated(
    user: TenantAdminUser,
    hospitalId: string,
    config: Prisma.HospitalRazorpayConfigGetPayload<{
      include: { activeCredential: true };
    }>,
  ): Promise<void> {
    await this.auditService.log({
      action: HOSPITAL_RAZORPAY_CONFIG_UPDATED,
      entity: 'HospitalRazorpayConfig',
      entityId: config.id,
      hospitalId,
      userId: user.sub,
      metadata: {
        enabled: config.enabled,
        keyId: config.activeCredential?.keyId ?? null,
        credentialVersion: config.activeCredential?.credentialVersion ?? null,
      },
    });
  }

  assertRouteTokenResolved(hospitalId: string | null): asserts hospitalId is string {
    if (!hospitalId) {
      throw new UnauthorizedException('Invalid Razorpay webhook route');
    }
  }
}