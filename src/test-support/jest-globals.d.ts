declare global {
  // eslint-disable-next-line no-var
  var failIfDatabaseUnavailable: (dbAvailable: boolean) => void;
}

export {};
