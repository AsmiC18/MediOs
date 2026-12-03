import { PrismaClient } from '@prisma/client';
import { isTestDatabaseRequired } from '../src/test-support/database-integration-test.util';

export default async function globalSetup(): Promise<void> {
  if (!isTestDatabaseRequired()) {
    return;
  }

  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error(
      'DATABASE_URL must be set in CI before database-backed tests run.',
    );
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`CI PostgreSQL probe failed for DATABASE_URL: ${detail}`);
  } finally {
    await prisma.$disconnect();
  }
}
