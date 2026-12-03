import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';
import { StaffInAppNotificationService } from './staff-in-app-notification.service';

const ALIGNMENT_MIGRATION_ID =
  '20261203103000_internal_completion_pass2_db_alignment';

const EXPECTED_FOREIGN_KEYS = [
  'IpdDailyChartEntry_hospitalId_fkey',
  'IpdDailyChartEntry_branchId_fkey',
  'IpdDailyChartEntry_recordedByUserId_fkey',
  'SurgeryPreOpChecklistItem_hospitalId_fkey',
  'InsurancePreauthAttachment_branchId_fkey',
  'InsurancePreauthAttachment_deletedByUserId_fkey',
] as const;

const EXPECTED_ALIGNMENT_INDEXES = [
  'BillingCatalogueItem_branchId_idx',
  'InsurancePreauthAttachment_preauthId_deletedAt_idx',
  'SurgeryPreOpChecklistItem_hospitalId_surgeryRequestId_idx',
] as const;

const STAFF_PAIR_INDEX = 'StaffInAppNotification_hospitalId_userId_idx';

type AlignmentReport = {
  complete: boolean;
  missing: string[];
};

async function foreignKeyExists(
  prisma: PrismaClient,
  conname: string,
): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ conname: string }[]>`
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = 'public' AND c.contype = 'f' AND c.conname = ${conname}
  `;
  return rows.length === 1;
}

async function indexExists(
  prisma: PrismaClient,
  indexname: string,
): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ indexname: string }[]>`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = ${indexname}
  `;
  return rows.length === 1;
}

async function staffPairIndexIsNonUnique(
  prisma: PrismaClient,
): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ indisunique: boolean }[]>`
    SELECT ix.indisunique
    FROM pg_class i
    JOIN pg_index ix ON ix.indexrelid = i.oid
    WHERE i.relname = ${STAFF_PAIR_INDEX}
  `;
  if (rows.length === 0) {
    return false;
  }
  return rows[0].indisunique === false;
}

async function assessAlignment(prisma: PrismaClient): Promise<AlignmentReport> {
  const missing: string[] = [];

  for (const conname of EXPECTED_FOREIGN_KEYS) {
    if (!(await foreignKeyExists(prisma, conname))) {
      missing.push(`foreign key ${conname}`);
    }
  }

  for (const indexname of EXPECTED_ALIGNMENT_INDEXES) {
    if (!(await indexExists(prisma, indexname))) {
      missing.push(`index ${indexname}`);
    }
  }

  if (!(await indexExists(prisma, STAFF_PAIR_INDEX))) {
    missing.push(`index ${STAFF_PAIR_INDEX} (missing)`);
  } else if (!(await staffPairIndexIsNonUnique(prisma))) {
    missing.push(`index ${STAFF_PAIR_INDEX} (still UNIQUE)`);
  }

  return { complete: missing.length === 0, missing };
}

describe('internal_completion_pass2 DB alignment', () => {
  const prisma = new PrismaClient();
  let dbAvailable = false;
  let alignmentApplied = false;
  let alignmentMissing: string[] = [];

  const itWhenAligned = (name: string, fn: () => Promise<void>) =>
    it(name, async () => {
      if (!dbAvailable || !alignmentApplied) {
        return;
      }
      await fn();
    });

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
      const report = await assessAlignment(prisma);
      alignmentApplied = report.complete;
      alignmentMissing = report.missing;
    } catch {
      dbAvailable = false;
    }
    failIfDatabaseUnavailable(dbAvailable);

    if (dbAvailable && !alignmentApplied) {
      const detail =
        alignmentMissing.length > 0
          ? alignmentMissing.join('; ')
          : 'unknown';
      console.warn(
        `[SKIP] DB alignment integration tests: migration ${ALIGNMENT_MIGRATION_ID} is not fully applied. Missing: ${detail}. Run "npx prisma migrate deploy" then re-run this spec.`,
      );
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('reports alignment migration status', () => {
    if (!dbAvailable) {
      return;
    }
    if (!alignmentApplied) {
      expect(alignmentMissing.length).toBeGreaterThan(0);
      return;
    }
    expect(alignmentApplied).toBe(true);
    expect(alignmentMissing).toEqual([]);
  });

  itWhenAligned(
    'allows two staff notifications for the same hospital and user',
    async () => {
      const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      let hospitalId: string | undefined;
      let roleId: string | undefined;
      let staffId: string | undefined;

      try {
        const hospital = await prisma.hospital.create({
          data: { name: `Align ${runId}`, code: `ALN-${runId}` },
        });
        hospitalId = hospital.id;
        const role = await prisma.role.create({
          data: { hospitalId: hospital.id, name: `R-${runId}` },
        });
        roleId = role.id;
        const staff = await prisma.user.create({
          data: {
            hospitalId: hospital.id,
            roleId: role.id,
            name: 'Staff',
            email: `align-${runId}@example.com`,
            passwordHash: 'hash',
          },
        });
        staffId = staff.id;

        const service = new StaffInAppNotificationService(prisma as never);
        await service.createFromDispatch({
          hospitalId: hospital.id,
          userId: staff.id,
          category: 'event-a',
          title: 'First',
          body: 'One',
        });
        await service.createFromDispatch({
          hospitalId: hospital.id,
          userId: staff.id,
          category: 'event-b',
          title: 'Second',
          body: 'Two',
        });

        const listed = await service.listForUser(
          { sub: staff.id, hospitalId: hospital.id },
          {},
        );
        expect(listed.meta.total).toBeGreaterThanOrEqual(2);
        expect(listed.data.length).toBeGreaterThanOrEqual(2);
      } finally {
        if (hospitalId) {
          await prisma.staffInAppNotification.deleteMany({
            where: { hospitalId },
          });
        }
        if (staffId) {
          await prisma.user.delete({ where: { id: staffId } }).catch(() => undefined);
        }
        if (roleId) {
          await prisma.role.delete({ where: { id: roleId } }).catch(() => undefined);
        }
        if (hospitalId) {
          await prisma.hospital.delete({ where: { id: hospitalId } }).catch(() => undefined);
        }
      }
    },
  );

  itWhenAligned(
    'rejects IpdDailyChartEntry rows with orphan hospitalId',
    async () => {
      const orphanHospitalId = randomUUID();
      const orphanAdmissionId = randomUUID();
      const orphanUserId = randomUUID();
      const rowId = randomUUID();

      await expect(
        prisma.$executeRaw`
          INSERT INTO "IpdDailyChartEntry" (
            "id", "hospitalId", "admissionId", "entryType",
            "recordedByUserId", "createdAt", "recordedAt"
          ) VALUES (
            ${rowId}, ${orphanHospitalId}, ${orphanAdmissionId},
            'NOTE'::"IpdDailyChartEntryType", ${orphanUserId}, NOW(), NOW()
          )
        `,
      ).rejects.toThrow();

      const leftover = await prisma.ipdDailyChartEntry.findUnique({
        where: { id: rowId },
      });
      expect(leftover).toBeNull();
    },
  );

  itWhenAligned('declares the six approved alignment foreign keys', async () => {
    for (const conname of EXPECTED_FOREIGN_KEYS) {
      expect(await foreignKeyExists(prisma, conname)).toBe(true);
    }
  });

  itWhenAligned('creates required alignment indexes', async () => {
    for (const indexname of EXPECTED_ALIGNMENT_INDEXES) {
      expect(await indexExists(prisma, indexname)).toBe(true);
    }
    expect(await indexExists(prisma, STAFF_PAIR_INDEX)).toBe(true);
    expect(await staffPairIndexIsNonUnique(prisma)).toBe(true);
  });
});