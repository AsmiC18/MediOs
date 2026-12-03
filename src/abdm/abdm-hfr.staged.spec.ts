import { ServiceUnavailableException } from '@nestjs/common';
import { AbdmRegistrationStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AbdmConfigService } from './abdm-config.service';
import { AbdmEnvironmentService } from './abdm-environment.service';
import { AbdmHfrService } from './abdm-hfr.service';
import { AbdmHfrSearchService } from './abdm-hfr-search.service';

describe('ABDM HFR staged registration guard', () => {
  const originalEnv = { ...process.env };
  const user = { sub: 'user-1', hospitalId: 'hospital-1', branchId: null };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function disabledEnvironment(): AbdmEnvironmentService {
    process.env.NODE_ENV = 'production';
    delete process.env.ABDM_ENABLED;
    process.env.ABDM_MOCK_MODE = 'false';
    return new AbdmEnvironmentService();
  }

  it('does not mark an HFR facility registered from config while integration is disabled', async () => {
    const prisma = {
      abdmHospitalConfig: { upsert: jest.fn() },
    };
    const service = new AbdmConfigService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      disabledEnvironment(),
    );

    await expect(
      service.updateConfig(user, { hfrStatus: AbdmRegistrationStatus.REGISTERED }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.abdmHospitalConfig.upsert).not.toHaveBeenCalled();
  });

  it('does not mark an HFR facility registered from registry link while integration is disabled', async () => {
    const prisma = {
      abdmHospitalConfig: {
        upsert: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    const search = {
      searchByFacilityId: jest.fn(),
    };
    const service = new AbdmHfrService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      search as unknown as AbdmHfrSearchService,
      disabledEnvironment(),
    );

    await expect(
      service.linkHfr(user, {
        hfrId: 'IN3410000261',
        verifyWithRegistry: true,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(search.searchByFacilityId).not.toHaveBeenCalled();
    expect(prisma.abdmHospitalConfig.upsert).not.toHaveBeenCalled();
  });

  it('stores a local HFR reference as pending while integration is disabled', async () => {
    const prisma = {
      abdmHospitalConfig: {
        upsert: jest.fn().mockResolvedValue({ id: 'cfg-1', hfrStatus: 'PENDING' }),
        findUnique: jest.fn().mockResolvedValue({
          hfrId: 'IN3410000261',
          hipId: null,
          hfrStatus: AbdmRegistrationStatus.PENDING,
          hfrFacilityName: null,
          hfrFacilityStatus: null,
          hfrVerifiedAt: null,
          lastSyncedAt: null,
        }),
      },
    };
    const service = new AbdmHfrService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      { searchByFacilityId: jest.fn() } as unknown as AbdmHfrSearchService,
      disabledEnvironment(),
    );

    const result = await service.linkHfr(user, { hfrId: 'IN3410000261' });

    expect(result.hfrStatus).toBe(AbdmRegistrationStatus.PENDING);
    expect(prisma.abdmHospitalConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          hfrStatus: AbdmRegistrationStatus.PENDING,
        }),
        update: expect.objectContaining({
          hfrStatus: AbdmRegistrationStatus.PENDING,
        }),
      }),
    );
  });

  it('still marks a mock registry match registered when mock mode is on', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.ABDM_ENABLED;
    process.env.ABDM_MOCK_MODE = 'true';
    const prisma = {
      abdmHospitalConfig: {
        upsert: jest.fn().mockResolvedValue({
          id: 'cfg-1',
          hfrStatus: AbdmRegistrationStatus.REGISTERED,
        }),
        findUnique: jest.fn().mockResolvedValue({
          hfrId: 'IN3410000261',
          hipId: null,
          hfrStatus: AbdmRegistrationStatus.REGISTERED,
          hfrFacilityName: 'MediOS Demo Hospital',
          hfrFacilityStatus: 'Approved',
          hfrVerifiedAt: new Date(),
          lastSyncedAt: new Date(),
        }),
      },
    };
    const search = {
      searchByFacilityId: jest.fn().mockResolvedValue({
        facilities: [
          {
            facilityId: 'IN3410000261',
            facilityName: 'MediOS Demo Hospital',
            facilityStatus: 'Approved',
          },
        ],
        mock: true,
      }),
    };
    const service = new AbdmHfrService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      search as unknown as AbdmHfrSearchService,
      new AbdmEnvironmentService(),
    );

    const result = await service.linkHfr(user, {
      hfrId: 'IN3410000261',
      verifyWithRegistry: true,
    });

    expect(result.hfrStatus).toBe(AbdmRegistrationStatus.REGISTERED);
    expect(prisma.abdmHospitalConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          hfrStatus: AbdmRegistrationStatus.REGISTERED,
        }),
      }),
    );
  });
});
