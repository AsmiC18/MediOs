import { PrismaClient } from '@prisma/client';
import {
  GLOBAL_PERMISSION_CATALOGUE,
  syncGlobalPermissionCatalogue,
  verifyGlobalPermissionCatalogue,
} from '../src/roles/permission-catalogue';

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await syncGlobalPermissionCatalogue(prisma);
    const verification = await verifyGlobalPermissionCatalogue(prisma);
    if (!verification.ok) {
      console.error('Permission sync completed but verification failed:');
      if (verification.missingNames.length > 0) {
        console.error(`  missing: ${verification.missingNames.join(', ')}`);
      }
      for (const mismatch of verification.descriptionMismatches) {
        console.error(
          `  description mismatch for ${mismatch.name}: expected "${mismatch.expected}", got "${mismatch.actual}"`,
        );
      }
      process.exit(1);
    }
    console.log(
      `Synced ${GLOBAL_PERMISSION_CATALOGUE.length} global permissions (idempotent upsert by name).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`permissions:sync failed: ${message}`);
  process.exit(1);
});