import {
  failIfDatabaseUnavailable,
  isTestDatabaseRequired,
} from './database-integration-test.util';

describe('database-integration-test.util', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('treats CI as requiring a database', () => {
    delete process.env.GITHUB_ACTIONS;
    process.env.CI = 'true';
    expect(isTestDatabaseRequired()).toBe(true);
  });

  it('treats GITHUB_ACTIONS as requiring a database', () => {
    delete process.env.CI;
    process.env.GITHUB_ACTIONS = 'true';
    expect(isTestDatabaseRequired()).toBe(true);
  });

  it('treats REQUIRE_TEST_DATABASE=true as requiring a database', () => {
    delete process.env.CI;
    delete process.env.GITHUB_ACTIONS;
    process.env.REQUIRE_TEST_DATABASE = 'true';
    expect(isTestDatabaseRequired()).toBe(true);
  });

  it('does not require a database locally by default', () => {
    delete process.env.CI;
    delete process.env.GITHUB_ACTIONS;
    delete process.env.REQUIRE_TEST_DATABASE;
    expect(isTestDatabaseRequired()).toBe(false);
    expect(() => failIfDatabaseUnavailable(false)).not.toThrow();
  });

  it('throws in CI when the database probe failed', () => {
    process.env.CI = 'true';
    expect(() => failIfDatabaseUnavailable(false)).toThrow(
      /PostgreSQL is required for database-backed tests/,
    );
  });
});
