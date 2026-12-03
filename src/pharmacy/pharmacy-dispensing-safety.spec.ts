import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import {
  PharmacyDispensingStatus,
  PharmacyStockMovementType,
  PrescriptionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { plainToInstance } from 'class-transformer';
import { CreateDispensingDto } from './dto/create-dispensing.dto';
import { PharmacyService } from './pharmacy.service';
import { findEligibleBatches, requireBatchSellingPrice } from './utils/fefo.util';

describe('Pharmacy dispensing safety', () => {
  const hospitalId = '11111111-1111-4111-8111-111111111111';
  const branchA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const branchB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const patientId = 'patient-1';
  const prescriptionId = 'rx-1';
  const prescriptionItemId = 'rx-item-1';
  const productId = 'product-1';
  const batchId = 'batch-1';

  const hospitalUser = {
    sub: 'user-hospital',
    hospitalId,
    branchId: null as string | null,
  };

  const branchUser = {
    sub: 'user-branch',
    hospitalId,
    branchId: branchA,
  };

  const product = {
    id: productId,
    hospitalId,
    branchId: branchA,
    name: 'Paracetamol',
    unit: 'tablet',
    isActive: true,
  };

  function prescription(status: PrescriptionStatus, quantity = 10) {
    return {
      id: prescriptionId,
      hospitalId,
      patientId,
      status,
      items: [
        {
          id: prescriptionItemId,
          quantity,
          medicationName: 'Paracetamol',
          clinicalDrugId: null,
        },
      ],
      encounter: { branchId: branchA },
    };
  }

  function batch(overrides: Record<string, unknown> = {}) {
    return {
      id: batchId,
      hospitalId,
      branchId: branchA,
      productId,
      batchNumber: 'B001',
      expiryDate: new Date('2030-01-01T00:00:00.000Z'),
      quantity: 100,
      sellingPrice: { toString: () => '12.50', valueOf: () => 12.5 },
      product,
      ...overrides,
    };
  }

  let prisma: {
    patient: { findUnique: jest.Mock };
    prescription: { findUnique: jest.Mock };
    pharmacyProduct: { findUnique: jest.Mock };
    pharmacyBatch: { findUnique: jest.Mock; findMany: jest.Mock; create: jest.Mock; update: jest.Mock };
    pharmacyDispensingItem: { aggregate: jest.Mock };
    pharmacyDispensing: {
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
    pharmacyStockMovement: { create: jest.Mock };
    branch: { findUnique: jest.Mock };
    hospitalFormularyEntry: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let service: PharmacyService;

  beforeEach(() => {
    prisma = {
      patient: {
        findUnique: jest.fn().mockResolvedValue({
          id: patientId,
          hospitalId,
          branchId: branchA,
          mergedIntoPatientId: null,
        }),
      },
      prescription: { findUnique: jest.fn() },
      pharmacyProduct: { findUnique: jest.fn().mockResolvedValue(product) },
      pharmacyBatch: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      pharmacyDispensingItem: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
      },
      pharmacyDispensing: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      pharmacyStockMovement: { create: jest.fn().mockResolvedValue({ id: 'mov-1' }) },
      branch: {
        findUnique: jest.fn().mockResolvedValue({ id: branchA, hospitalId }),
      },
      hospitalFormularyEntry: { findUnique: jest.fn() },
      $transaction: jest.fn(),
    };
    service = new PharmacyService(
      prisma as unknown as PrismaService,
      { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService,
    );
  });

  it('rejects duplicate prescription item lines before dispensing', async () => {
    prisma.prescription.findUnique.mockResolvedValue(prescription(PrescriptionStatus.ACTIVE, 10));

    await expect(
      service.prepareDispensing(hospitalUser, {
        patientId,
        prescriptionId,
        items: [
          { prescriptionItemId, productId, batchId, quantity: 2 },
          { prescriptionItemId, productId, batchId, quantity: 2 },
        ],
      }),
    ).rejects.toThrow(/Duplicate prescription item/);
    expect(prisma.pharmacyBatch.findUnique).not.toHaveBeenCalled();
  });

  it('rejects duplicate prescriptionItemId values in the DTO', async () => {
    const dto = plainToInstance(CreateDispensingDto, {
      patientId: '11111111-1111-4111-8111-111111111111',
      prescriptionId: '22222222-2222-4222-8222-222222222222',
      items: [
        {
          prescriptionItemId: '33333333-3333-4333-8333-333333333333',
          productId: '44444444-4444-4444-8444-444444444444',
          quantity: 1,
        },
        {
          prescriptionItemId: '33333333-3333-4333-8333-333333333333',
          productId: '44444444-4444-4444-8444-444444444444',
          quantity: 1,
        },
      ],
    });

    const errors = await validate(dto);
    expect(errors.some((error) =>
      JSON.stringify(error.constraints ?? {}).includes(
        'Duplicate prescriptionItemId',
      ),
    )).toBe(true);
  });

  it('rejects dispensing after the prescription is completed', async () => {
    prisma.prescription.findUnique.mockResolvedValue(
      prescription(PrescriptionStatus.COMPLETED),
    );

    await expect(
      service.prepareDispensing(hospitalUser, {
        patientId,
        prescriptionId,
        items: [{ prescriptionItemId, productId, batchId, quantity: 1 }],
      }),
    ).rejects.toThrow(/completed prescription/);
  });

  it('rejects dispensing after the prescription is cancelled', async () => {
    prisma.prescription.findUnique.mockResolvedValue(
      prescription(PrescriptionStatus.CANCELLED),
    );

    await expect(
      service.prepareDispensing(hospitalUser, {
        patientId,
        prescriptionId,
        items: [{ prescriptionItemId, productId, batchId, quantity: 1 }],
      }),
    ).rejects.toThrow(/cancelled prescription/);
  });

  it('rejects a batch with a null selling price', async () => {
    prisma.prescription.findUnique.mockResolvedValue(prescription(PrescriptionStatus.ACTIVE));
    prisma.pharmacyBatch.findUnique.mockResolvedValue(
      batch({ sellingPrice: null }),
    );

    await expect(
      service.prepareDispensing(branchUser, {
        patientId,
        prescriptionId,
        items: [{ prescriptionItemId, productId, batchId, quantity: 1 }],
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.prepareDispensing(branchUser, {
        patientId,
        prescriptionId,
        items: [{ prescriptionItemId, productId, batchId, quantity: 1 }],
      }),
    ).rejects.toThrow(/no selling price/);
  });

  it('does not treat a missing selling price as zero', () => {
    expect(() =>
      requireBatchSellingPrice({ batchNumber: 'B001', sellingPrice: null }),
    ).toThrow(/no selling price/);
  });

  it('rejects a branch user creating a batch for another branch', async () => {
    prisma.pharmacyProduct.findUnique.mockResolvedValue(product);

    await expect(
      service.createBatch(branchUser, {
        productId,
        branchId: branchB,
        batchNumber: 'B-OTHER',
        expiryDate: '2030-01-01',
        quantity: 5,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.pharmacyBatch.create).not.toHaveBeenCalled();
  });

  it('rejects dispensing a batch from another branch', async () => {
    prisma.prescription.findUnique.mockResolvedValue(prescription(PrescriptionStatus.ACTIVE));
    prisma.pharmacyBatch.findUnique.mockResolvedValue(
      batch({ id: 'batch-b', branchId: branchB }),
    );

    await expect(
      service.prepareDispensing(hospitalUser, {
        patientId,
        prescriptionId,
        items: [
          {
            prescriptionItemId,
            productId,
            batchId: 'batch-b',
            quantity: 1,
          },
        ],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('limits FEFO allocation to the requested branch', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    await findEligibleBatches(
      { pharmacyBatch: { findMany } } as never,
      { hospitalId, productId, branchId: branchA },
    );

    expect(findMany.mock.calls[0][0].where.branchId).toBe(branchA);
    expect(findMany.mock.calls[0][0].where.OR).toBeUndefined();
  });

  it('rechecks remaining quantity inside the stock transaction', async () => {
    prisma.prescription.findUnique.mockResolvedValue(prescription(PrescriptionStatus.ACTIVE, 5));
    prisma.pharmacyBatch.findUnique.mockResolvedValue(batch());
    prisma.$transaction.mockImplementation(async (callback) =>
      callback({
        $queryRaw: jest.fn().mockResolvedValue([{ id: prescriptionId }]),
        prescription: {
          findUnique: jest.fn().mockResolvedValue(prescription(PrescriptionStatus.ACTIVE, 5)),
        },
        pharmacyDispensingItem: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: 4 } }),
        },
        pharmacyBatch: {
          findUniqueOrThrow: jest.fn(),
          update: jest.fn(),
        },
      }),
    );

    await expect(
      service.createDispensing(branchUser, {
        patientId,
        prescriptionId,
        items: [{ prescriptionItemId, productId, batchId, quantity: 2 }],
      }),
    ).rejects.toThrow(/exceed prescribed quantity/);
  });

  it('restores stock and writes one RETURN only when cancellation claims the row', async () => {
    const dispensing = {
      id: 'disp-1',
      hospitalId,
      branchId: branchA,
      patientId,
      prescriptionId,
      status: PharmacyDispensingStatus.DISPENSED,
      items: [{ batchId, productId, quantity: 2 }],
      patient: {},
      prescription: {},
      createdBy: {},
    };
    let ownedReads = 0;
    prisma.pharmacyDispensing.findUnique.mockImplementation(async () => {
      ownedReads += 1;
      if (ownedReads <= 2) {
        return dispensing;
      }
      return {
        ...dispensing,
        status: PharmacyDispensingStatus.CANCELLED,
      };
    });
    prisma.pharmacyDispensing.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    prisma.pharmacyDispensing.findUniqueOrThrow.mockResolvedValue({
      ...dispensing,
      status: PharmacyDispensingStatus.CANCELLED,
    });
    prisma.pharmacyBatch.findUnique.mockResolvedValue(batch());
    prisma.pharmacyBatch.update.mockResolvedValue(batch({ quantity: 102 }));

    prisma.$transaction.mockImplementation(async (callback) =>
      callback({
        ...prisma,
        pharmacyBatch: {
          ...prisma.pharmacyBatch,
          findUnique: jest.fn().mockResolvedValue(batch()),
        },
        $executeRaw: jest.fn().mockResolvedValue(undefined),
      }),
    );

    await service.cancelDispensing(branchUser, dispensing.id);
    await service.cancelDispensing(branchUser, dispensing.id);

    const returns = prisma.pharmacyStockMovement.create.mock.calls.filter(
      (call) => call[0].data.movementType === PharmacyStockMovementType.RETURN,
    );
    expect(returns).toHaveLength(1);
    expect(prisma.pharmacyDispensing.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.pharmacyBatch.update).toHaveBeenCalledTimes(1);
  });
});
