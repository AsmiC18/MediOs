import { failIfDatabaseUnavailable } from './database-integration-test.util';

declare global {
  // eslint-disable-next-line no-var
  var failIfDatabaseUnavailable: (dbAvailable: boolean) => void;
}

globalThis.failIfDatabaseUnavailable = failIfDatabaseUnavailable;
