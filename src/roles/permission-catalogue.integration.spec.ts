import { PrismaClient } from '@prisma/client';
import {
  GLOBAL_PERMISSION_CATALOGUE,
  syncGlobalPermissionCatalogue,
  verifyGlobalPermissionCatalogue,
} from './permission-catalogue';

describe('Global permission catalogue synchronization', () => {
  const prisma = new PrismaClient();
  let dbAvailable = false;

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    if (dbAvailable) {
      await prisma.$disconnect();
    }
  });

  const itWithDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  };

  itWithDb('matches canonical catalogue and required permissions', async () => {
    await syncGlobalPermissionCatalogue(prisma);

    const verification = await verifyGlobalPermissionCatalogue(prisma);
    expect(verification.ok).toBe(true);
    expect(verification.expectedCount).toBe(GLOBAL_PERMISSION_CATALOGUE.length);
    expect(verification.matchedCount).toBe(GLOBAL_PERMISSION_CATALOGUE.length);

    const rows = await prisma.permission.findMany({
      where: {
        name: { in: GLOBAL_PERMISSION_CATALOGUE.map((entry) => entry.name) },
      },
    });
    const byName = new Map(rows.map((row) => [row.name, row]));
    for (const required of [
      'opd:read',
      'notifications:delivery:manage',
      'roles:manage',
      'patients:read',
    ]) {
      expect(byName.has(required)).toBe(true);
    }
  });

  itWithDb('is idempotent and preserves descriptions', async () => {
    const catalogueNames = GLOBAL_PERMISSION_CATALOGUE.map((entry) => entry.name);

    await syncGlobalPermissionCatalogue(prisma);
    const first = await prisma.permission.findMany({
      where: { name: { in: catalogueNames } },
      orderBy: { name: 'asc' },
    });

    await syncGlobalPermissionCatalogue(prisma);
    const second = await prisma.permission.findMany({
      where: { name: { in: catalogueNames } },
      orderBy: { name: 'asc' },
    });

    expect(second).toEqual(first);
  });
});
