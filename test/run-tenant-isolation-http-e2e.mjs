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

const child = spawnSync(
  'npx jest --config ./test/jest-e2e.json --testPathPatterns=tenant-isolation-http --runInBand',
  {
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      TENANT_TEST_DATABASE_URL: tenantUrl,
      REQUIRE_TEST_DATABASE: 'true',
    },
  },
);

process.exit(child.status ?? 1);