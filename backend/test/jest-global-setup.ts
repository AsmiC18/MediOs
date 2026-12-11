import { PrismaClient } from '@prisma/client';
import { syncGlobalPermissionCatalogue } from '../src/roles/permission-catalogue';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';
import {
  ApprovedTestDatabaseConfigError,
  assertApprovedTestDatabaseActive,
  assertApprovedTestDatabaseConfiguredUrl,
} from './support/isolated-test-database.util';

export default async function globalSetup(): Promise<void> {
  if (!isTestDatabaseRequired()) {
    return;
  }

  let databaseUrl: string;
  try {
    databaseUrl = assertApprovedTestDatabaseConfiguredUrl(process.env.DATABASE_URL);
  } catch (error) {
    if (error instanceof ApprovedTestDatabaseConfigError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Test database configuration rejected: ${detail}`);
  }

  try {
    await assertApprovedTestDatabaseActive(databaseUrl);
  } catch (error) {
    if (error instanceof ApprovedTestDatabaseConfigError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Test database verification failed: ${detail}`);
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    await syncGlobalPermissionCatalogue(prisma);
  } catch (error) {
    if (error instanceof ApprovedTestDatabaseConfigError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Test database permission sync failed: ${detail}`);
  } finally {
    await prisma.$disconnect();
  }
}