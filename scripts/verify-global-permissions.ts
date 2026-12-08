import { PrismaClient } from '@prisma/client';
import { verifyGlobalPermissionCatalogue } from '../src/roles/permission-catalogue';

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const result = await verifyGlobalPermissionCatalogue(prisma);
    if (!result.ok) {
      console.error(
        `Permission catalogue verification failed: matched ${result.matchedCount}/${result.expectedCount}.`,
      );
      if (result.missingNames.length > 0) {
        console.error(`  missing (${result.missingNames.length}):`);
        for (const name of result.missingNames) {
          console.error(`    - ${name}`);
        }
      }
      if (result.descriptionMismatches.length > 0) {
        console.error(`  description mismatches (${result.descriptionMismatches.length}):`);
        for (const mismatch of result.descriptionMismatches) {
          console.error(
            `    - ${mismatch.name}: expected "${mismatch.expected}", got "${mismatch.actual}"`,
          );
        }
      }
      console.error(
        'Run npm run permissions:sync after migrate deploy to align the database.',
      );
      process.exit(1);
    }
    console.log(
      `Permission catalogue verification passed (${result.expectedCount} permissions).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`permissions:verify failed: ${message}`);
  process.exit(1);
});