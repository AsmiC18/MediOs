import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { UpsertHospitalEmailConfigDto } from './dto/upsert-hospital-email-config.dto';
import {
  assertValidFromEmail,
  HOSPITAL_EMAIL_NOT_CONFIGURED,
  HOSPITAL_RESEND_API_KEY_INVALID,
  formatResendFromAddress,
} from './hospital-email-config.constants';
import { TenantAdminUser } from './hospitals.service';

export type HospitalEmailConfigPublic = {
  hospitalId: string;
  fromName: string;
  fromEmail: string;
  enabled: boolean;
  hasHospitalResendApiKey: boolean;
  updatedAt: Date;
};

export type ResolvedHospitalResendSendConfig =
  | { ready: false; reason: string }
  | {
      ready: true;
      from: string;
      apiKey: string;
    };

const HOSPITAL_EMAIL_CONFIG_UPDATED = 'hospitals:email_config:updated';

@Injectable()
export class HospitalEmailConfigService {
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

  private toPublic(
    row: Prisma.HospitalEmailConfigGetPayload<object>,
  ): HospitalEmailConfigPublic {
    return {
      hospitalId: row.hospitalId,
      fromName: row.fromName,
      fromEmail: row.fromEmail,
      enabled: row.enabled,
      hasHospitalResendApiKey: !!row.resendApiKeyCiphertext,
      updatedAt: row.updatedAt,
    };
  }

  async getForHospital(
    user: TenantAdminUser,
    hospitalId: string,
  ): Promise<HospitalEmailConfigPublic | null> {
    this.assertHospitalAccess(user, hospitalId);

    const row = await this.prisma.hospitalEmailConfig.findUnique({
      where: { hospitalId },
    });
    return row ? this.toPublic(row) : null;
  }

  async upsertForHospital(
    user: TenantAdminUser,
    hospitalId: string,
    dto: UpsertHospitalEmailConfigDto,
  ): Promise<HospitalEmailConfigPublic> {
    this.assertHospitalAccess(user, hospitalId);

    try {
      assertValidFromEmail(dto.fromEmail);
    } catch {
      throw new BadRequestException('fromEmail must be a valid email address');
    }

    const hospital = await this.prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { id: true },
    });
    if (!hospital) {
      throw new NotFoundException('Hospital not found');
    }

    let ciphertext: string | null | undefined;
    if (dto.resendApiKey !== undefined) {
      const trimmed = dto.resendApiKey?.trim() ?? '';
      if (trimmed) {
        if (!this.fieldEncryption.isConfigured()) {
          throw new BadRequestException(
            'FIELD_ENCRYPTION_KEY is required to store a hospital Resend API key',
          );
        }
        ciphertext = this.fieldEncryption.encrypt(trimmed);
        if (!ciphertext) {
          throw new BadRequestException('Failed to encrypt Resend API key');
        }
      } else {
        ciphertext = null;
      }
    }

    const data: Prisma.HospitalEmailConfigUncheckedCreateInput = {
      hospitalId,
      fromName: dto.fromName.trim(),
      fromEmail: dto.fromEmail.trim().toLowerCase(),
      enabled: dto.enabled,
    };

    if (ciphertext !== undefined) {
      data.resendApiKeyCiphertext = ciphertext;
    }

    const row = await this.prisma.hospitalEmailConfig.upsert({
      where: { hospitalId },
      create: data,
      update: {
        fromName: data.fromName,
        fromEmail: data.fromEmail,
        enabled: data.enabled,
        ...(ciphertext !== undefined
          ? { resendApiKeyCiphertext: ciphertext }
          : {}),
      },
    });

    await this.auditService.log({
      action: HOSPITAL_EMAIL_CONFIG_UPDATED,
      entity: 'HospitalEmailConfig',
      entityId: row.id,
      hospitalId,
      branchId: user.branchId ?? undefined,
      userId: user.sub,
      metadata: {
        enabled: row.enabled,
        fromEmail: row.fromEmail,
        hasHospitalResendApiKey: !!row.resendApiKeyCiphertext,
      },
    });

    return this.toPublic(row);
  }

  /**
   * Resolves Resend credentials for a single hospital.
   * Never loads or applies another hospital's sender identity or encrypted key.
   */
  async resolveResendSendConfig(
    hospitalId: string,
  ): Promise<ResolvedHospitalResendSendConfig> {
    const row = await this.prisma.hospitalEmailConfig.findFirst({
      where: { hospitalId },
    });

    if (!row || !row.enabled) {
      return { ready: false, reason: HOSPITAL_EMAIL_NOT_CONFIGURED };
    }

    try {
      assertValidFromEmail(row.fromEmail);
    } catch {
      return { ready: false, reason: HOSPITAL_EMAIL_NOT_CONFIGURED };
    }

    const from = formatResendFromAddress(row.fromName, row.fromEmail);

    let apiKey = '';
    if (row.resendApiKeyCiphertext) {
      if (!this.fieldEncryption.isConfigured()) {
        return { ready: false, reason: HOSPITAL_RESEND_API_KEY_INVALID };
      }
      const decrypted = this.fieldEncryption.decrypt(
        row.resendApiKeyCiphertext,
      );
      apiKey = decrypted?.trim() ?? '';
      if (!apiKey) {
        return { ready: false, reason: HOSPITAL_RESEND_API_KEY_INVALID };
      }
    } else {
      apiKey = process.env.RESEND_API_KEY?.trim() ?? '';
    }

    if (!apiKey) {
      return { ready: false, reason: 'resend_api_key_missing' };
    }

    return { ready: true, from, apiKey };
  }
}