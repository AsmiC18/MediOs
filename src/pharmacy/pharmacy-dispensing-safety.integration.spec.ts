import {
  ClinicalEncounterStatus,
  ClinicalEncounterType,
  PharmacyDispensingStatus,
  PharmacyStockMovementType,
  PrescriptionStatus,
  PrismaClient,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { PharmacyService } from './pharmacy.service';

describe('Pharmacy dispensing safety (integration)', () => {
  const prisma = new PrismaClient();
  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  let hospitalId: string;
  let branchId: string;
  let otherBranchId: string;
  let userId: string;
  let patientId: string;
  let productId: string;
  let batchId: string;
  let service: PharmacyService;

  const user = () => ({
    sub: userId,
    hospitalId,
    branchId,
  });

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }

    service = new PharmacyService(
      prisma as unknown as PrismaService,
      { log: async () => undefined } as unknown as AuditService,
    );

    const hospital = await prisma.hospital.create({
      data: { name: `Pharm P0 ${runId}`, code: `P0-${runId}` },
    });
    hospitalId = hospital.id;

    const branch = await prisma.branch.create({
      data: { hospitalId, name: 'Main', code: `BR-${runId}` },
    });
    branchId = branch.id;

    const otherBranch = await prisma.branch.create({
      data: { hospitalId, name: 'Other', code: `OB-${runId}` },
    });
    otherBranchId = otherBranch.id;

    const role = await prisma.role.create({
      data: { hospitalId, name: `PharmP0-${runId}` },
    });

    const pharmacist = await prisma.user.create({
      data: {
        hospitalId,
        branchId,
        roleId: role.id,
        name: 'Pharmacist',
        email: `p0-${runId}@example.com`,
        passwordHash: 'hash',
      },
    });
    userId = pharmacist.id;

    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        branchId,
        firstName: 'P0',
        lastName: runId,
        phone: `8${String(Date.now()).slice(-9)}`,
      },
    });
    patientId = patient.id;

    const product = await prisma.pharmacyProduct.create({
      data: {
        hospitalId,
        branchId,
        name: `Med ${runId}`,
        unit: 'tab',
        sku: `P0-${runId}`,
      },
    });
    productId = product.id;

    const createdBatch = await prisma.pharmacyBatch.create({
      data: {
        hospitalId,
        branchId,
        productId,
        batchNumber: `BAT-${runId}`,
        expiryDate: new Date('2031-01-01T00:00:00.000Z'),
        quantity: 50,
        sellingPrice: 10,
      },
    });
    batchId = createdBatch.id;
  });

  afterAll(async () => {
    if (!dbAvailable) {
      return;
    }
    await prisma.hospital.delete({ where: { id: hospitalId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  function itDb(name: string, fn: () => Promise<void>) {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  }

  async function createPrescription(quantity: number, status = PrescriptionStatus.ACTIVE) {
    const encounter = await prisma.clinicalEncounter.create({
      data: {
        hospitalId,
        branchId,
        patientId,
        providerUserId: userId,
        encounterType: ClinicalEncounterType.OPD,
        status: ClinicalEncounterStatus.OPEN,
      },
    });
    return prisma.prescription.create({
      data: {
        hospitalId,
        encounterId: encounter.id,
        patientId,
        prescribedByUserId: userId,
        status,
        items: {
          create: { medicationName: 'Med', quantity },
        },
      },
      include: { items: true },
    });
  }

  itDb('concurrent partial fills cannot exceed the prescribed quantity', async () => {
    const prescription = await createPrescription(5);
    const itemId = prescription.items[0]!.id;
    const before = await prisma.pharmacyBatch.findUniqueOrThrow({
      where: { id: batchId },
    });

    const results = await Promise.allSettled([
      service.createDispensing(user(), {
        patientId,
        prescriptionId: prescription.id,
        items: [
          { prescriptionItemId: itemId, productId, batchId, quantity: 3 },
        ],
      }),
      service.createDispensing(user(), {
        patientId,
        prescriptionId: prescription.id,
        items: [
          { prescriptionItemId: itemId, productId, batchId, quantity: 3 },
        ],
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    expect(fulfilled).toHaveLength(1);

    const dispensed = await prisma.pharmacyDispensingItem.aggregate({
      where: {
        prescriptionItemId: itemId,
        dispensing: { status: { not: PharmacyDispensingStatus.CANCELLED } },
      },
      _sum: { quantity: true },
    });
    expect(dispensed._sum.quantity).toBe(3);

    const after = await prisma.pharmacyBatch.findUniqueOrThrow({
      where: { id: batchId },
    });
    expect(after.quantity).toBe(before.quantity - 3);
  });

  itDb('two concurrent cancellations restore stock once', async () => {
    const prescription = await createPrescription(4);
    const itemId = prescription.items[0]!.id;
    const before = await prisma.pharmacyBatch.findUniqueOrThrow({
      where: { id: batchId },
    });
    const dispensing = await service.createDispensing(user(), {
      patientId,
      prescriptionId: prescription.id,
      items: [{ prescriptionItemId: itemId, productId, batchId, quantity: 2 }],
    });

    const results = await Promise.allSettled([
      service.cancelDispensing(user(), dispensing.id),
      service.cancelDispensing(user(), dispensing.id),
    ]);

    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);

    const stored = await prisma.pharmacyDispensing.findUniqueOrThrow({
      where: { id: dispensing.id },
    });
    expect(stored.status).toBe(PharmacyDispensingStatus.CANCELLED);

    const returns = await prisma.pharmacyStockMovement.count({
      where: {
        referenceId: dispensing.id,
        movementType: PharmacyStockMovementType.RETURN,
      },
    });
    expect(returns).toBe(1);

    const after = await prisma.pharmacyBatch.findUniqueOrThrow({
      where: { id: batchId },
    });
    expect(after.quantity).toBe(before.quantity);
  });

  itDb('does not let a branch user dispense another branch batch', async () => {
    const otherBatch = await prisma.pharmacyBatch.create({
      data: {
        hospitalId,
        branchId: otherBranchId,
        productId,
        batchNumber: `OTH-${runId}`,
        expiryDate: new Date('2031-02-01T00:00:00.000Z'),
        quantity: 20,
        sellingPrice: 10,
      },
    });
    const prescription = await createPrescription(2);

    await expect(
      service.createDispensing(user(), {
        patientId,
        prescriptionId: prescription.id,
        branchId: otherBranchId,
        items: [
          {
            prescriptionItemId: prescription.items[0]!.id,
            productId,
            batchId: otherBatch.id,
            quantity: 1,
          },
        ],
      }),
    ).rejects.toThrow(/not permitted/);
  });
});
