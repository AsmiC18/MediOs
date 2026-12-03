import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const envPath = path.join(process.cwd(), '.env');
const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';

function readKey(key) {
  const fromProcess = process.env[key]?.trim();
  if (fromProcess) return fromProcess;
  const match = envText.match(new RegExp(`^${key}=(.+)$`, 'm'));
  if (!match) return null;
  return match[1].trim().replace(/^"|"$/g, '');
}

let tenantUrl = readKey('TENANT_TEST_DATABASE_URL');
if (!tenantUrl) {
  const base = readKey('DATABASE_URL');
  if (!base) {
    console.error('Missing TENANT_TEST_DATABASE_URL and DATABASE_URL');
    process.exit(1);
  }
  tenantUrl = base.replace(/\/([^/?]+)(\?.*)?$/, '/medios_test$2');
}

const baseEnv = {
  ...process.env,
  TENANT_TEST_DATABASE_URL: tenantUrl,
  REQUIRE_TEST_DATABASE: 'true',
};

function runStep(label, command) {
  console.log(`\n=== ${label} ===\n`);
  const child = spawnSync(command, {
    stdio: 'inherit',
    shell: true,
    env: baseEnv,
  });
  if ((child.status ?? 1) !== 0) {
    process.exit(child.status ?? 1);
  }
}

runStep(
  'Phase 8 — Access token session binding HTTP e2e',
  'npx jest --config ./test/jest-e2e.json --testPathPatterns=tenant-isolation-http-session-binding --runInBand',
);

runStep(
  'Phase 7 — Session authorization HTTP e2e',
  'npx jest --config ./test/jest-e2e.json --testPathPatterns=tenant-isolation-http-session-auth --runInBand',
);

runStep(
  'Phase 6 — Administrative RBAC HTTP e2e',
  'npx jest --config ./test/jest-e2e.json --testPathPatterns=tenant-isolation-http-admin-rbac --runInBand',
);

runStep(
  'Phase 4 — RBAC negative HTTP e2e',
  'npx jest --config ./test/jest-e2e.json --testPathPatterns=tenant-isolation-http-rbac --runInBand',
);

runStep(
  'Phase 3 — HTTP tenant isolation regression',
  'npx jest --config ./test/jest-e2e.json --testPathPatterns=tenant-isolation-http.e2e-spec --runInBand',
);

runStep(
  'Phase 2 — service tenant isolation regression',
  'node src/test-support/tenant-isolation/run-tenant-isolation-jest.mjs',
);

runStep('Prisma validate', 'npx prisma validate');

runStep('Backend build', 'npm run build');

console.log(
  '\nSecurity regression (Phases 8, 7, 6, 4, 3, 2) completed successfully.\n',
);