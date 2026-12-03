/**
 * When true, database-backed integration tests must connect or fail (CI / explicit opt-in).
 */
export function isTestDatabaseRequired(): boolean {
  return (
    process.env.CI === 'true' ||
    process.env.GITHUB_ACTIONS === 'true' ||
    process.env.REQUIRE_TEST_DATABASE === 'true'
  );
}

const DATABASE_REQUIRED_MESSAGE =
  'PostgreSQL is required for database-backed tests. Set DATABASE_URL, apply migrations, and ensure the server is reachable.';

/**
 * In CI (or when REQUIRE_TEST_DATABASE=true), throw if the probe marked the DB unavailable.
 * Locally, no-op so optional DB tests can skip without failing the suite.
 */
export function failIfDatabaseUnavailable(dbAvailable: boolean): void {
  if (!dbAvailable && isTestDatabaseRequired()) {
    throw new Error(DATABASE_REQUIRED_MESSAGE);
  }
}
