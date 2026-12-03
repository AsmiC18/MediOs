import { PrismaClient } from '@prisma/client';
import {
  collectIsolatedDatabaseEvidence,
  IsolatedDatabaseEvidence,
  ISOLATED_E2E_DATABASE_NAME,
} from '../../../test/support/isolated-test-database.util';
import { databaseNameFromUrl } from '../../../test/support/database-url.util';
import { isTestDatabaseRequired } from '../database-integration-test.util';

const DEV_DATABASE_BLOCKLIST = new Set(['medios']);

export class TenantTestDatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenantTestDatabaseConfigError';
  }
}

export type IsolatedTenantDatabaseHandle = {
  prisma: PrismaClient;
  evidence: Pick<
    IsolatedDatabaseEvidence,
    'isolated' | 'configuredDatabaseName' | 'activeDatabaseName' | 'reason'
  >;
};

function parseConfiguredTenantTestUrl(): string | null {
  const configured = process.env.TENANT_TEST_DATABASE_URL?.trim();
  if (!configured) {
    return null;
  }

  const databaseName = databaseNameFromUrl(configured);
  if (!databaseName) {
    throw new TenantTestDatabaseConfigError(
      'TENANT_TEST_DATABASE_URL is not a valid PostgreSQL connection string (missing database name).',
    );
  }

  if (DEV_DATABASE_BLOCKLIST.has(databaseName)) {
    throw new TenantTestDatabaseConfigError(
      `TENANT_TEST_DATABASE_URL must not target the development database "${databaseName}". Use "${ISOLATED_E2E_DATABASE_NAME}" only.`,
    );
  }

  if (databaseName !== ISOLATED_E2E_DATABASE_NAME) {
    throw new TenantTestDatabaseConfigError(
      `TENANT_TEST_DATABASE_URL must name database "${ISOLATED_E2E_DATABASE_NAME}" (configured name: "${databaseName}").`,
    );
  }

  return configured;
}

/**
 * When CI or REQUIRE_TEST_DATABASE=true, tenant-isolation tests must have a valid URL before any work.
 */
export function assertTenantTestDatabaseConfigured(): void {
  if (!isTestDatabaseRequired()) {
    return;
  }
  parseConfiguredTenantTestUrl();
}

function redactEvidence(
  evidence: IsolatedDatabaseEvidence,
): IsolatedTenantDatabaseHandle['evidence'] {
  return {
    isolated: evidence.isolated,
    configuredDatabaseName: evidence.configuredDatabaseName,
    activeDatabaseName: evidence.activeDatabaseName,
    reason: evidence.reason,
  };
}

/**
 * Connects only when TENANT_TEST_DATABASE_URL points at the isolated `medios_test` database
 * and PostgreSQL reports the same active database name.
 *
 * Does not read DATABASE_URL or `.env`. Does not rewrite connection URLs.
 */
export async function connectIsolatedTenantDatabase(): Promise<IsolatedTenantDatabaseHandle | null> {
  let databaseUrl: string;
  try {
    const resolved = parseConfiguredTenantTestUrl();
    if (!resolved) {
      if (isTestDatabaseRequired()) {
        throw new TenantTestDatabaseConfigError(
          'TENANT_TEST_DATABASE_URL is required for tenant-isolation tests when CI=true or REQUIRE_TEST_DATABASE=true.',
        );
      }
      return null;
    }
    databaseUrl = resolved;
  } catch (error) {
    if (isTestDatabaseRequired()) {
      throw error;
    }
    return null;
  }

  let evidence: IsolatedDatabaseEvidence;
  try {
    evidence = await collectIsolatedDatabaseEvidence(databaseUrl);
  } catch (error) {
    if (isTestDatabaseRequired()) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new TenantTestDatabaseConfigError(
        `Could not verify isolated test database connectivity: ${detail}`,
      );
    }
    return null;
  }

  if (!evidence.isolated) {
    if (isTestDatabaseRequired()) {
      throw new TenantTestDatabaseConfigError(
        evidence.reason ||
          `Refusing tenant-isolation run: active database is not "${ISOLATED_E2E_DATABASE_NAME}".`,
      );
    }
    return null;
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    await prisma.$disconnect().catch(() => undefined);
    if (isTestDatabaseRequired()) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new TenantTestDatabaseConfigError(
        `Could not connect to isolated test database: ${detail}`,
      );
    }
    return null;
  }

  return { prisma, evidence: redactEvidence(evidence) };
}

export function createTenantIsolationIt(
  dbAvailable: boolean,
): (name: string, fn: () => Promise<void>) => void {
  return (name, fn) => {
    it(name, async () => {
      if (!dbAvailable) {
        if (isTestDatabaseRequired()) {
          assertTenantTestDatabaseConfigured();
        }
        return;
      }
      await fn();
    });
  };
}

export function describeTenantIsolation(
  suiteName: string,
  register: (ctx: {
    itIso: (name: string, fn: () => Promise<void>) => void;
    getDb: () => IsolatedTenantDatabaseHandle | null;
  }) => void,
): void {
  let handle: IsolatedTenantDatabaseHandle | null = null;

  beforeAll(async () => {
    assertTenantTestDatabaseConfigured();
    handle = await connectIsolatedTenantDatabase();
  });

  afterAll(async () => {
    if (handle) {
      await handle.prisma.$disconnect();
    }
  });

  const itIso = createTenantIsolationIt(!!handle);
  describe(suiteName, () => {
    register({
      itIso,
      getDb: () => handle,
    });
  });
}