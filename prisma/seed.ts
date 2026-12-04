import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { bootstrapHospitalRoleCatalogue } from '../src/roles/role-bootstrap.util';
import {
  bootstrapPlanCatalogue,
  ensureDemoHospitalStarterPlan,
} from '../src/plans/plan-bootstrap.util';
import { upsertDevelopmentIcd10Fixture } from '../src/clinical/icd10/icd10-development-fixture';
import {
  GLOBAL_PERMISSION_CATALOGUE,
  syncGlobalPermissionCatalogue,
} from '../src/roles/permission-catalogue';
import { requireSeedAdminPassword } from '../src/seed/seed-admin-password.util';

const prisma = new PrismaClient();

async function grantPermission(roleId: string, permissionId: string) {
  await prisma.rolePermission.upsert({
    where: {
      roleId_permissionId: {
        roleId,
        permissionId,
      },
    },
    update: {},
    create: {
      roleId,
      permissionId,
    },
  });
}

async function main() {
  const hospital = await prisma.hospital.upsert({
    where: {
      code: 'DEMO',
    },
    update: {
      name: 'MediOS Demo Hospital',
    },
    create: {
      name: 'MediOS Demo Hospital',
      code: 'DEMO',
    },
  });

  const role = await prisma.role.upsert({
    where: {
      hospitalId_name: {
        hospitalId: hospital.id,
        name: 'ADMIN',
      },
    },
    update: {
      description: 'System administrator',
    },
    create: {
      hospitalId: hospital.id,
      name: 'ADMIN',
      description: 'System administrator',
    },
  });

  const receptionistRole = await prisma.role.upsert({
    where: {
      hospitalId_name: {
        hospitalId: hospital.id,
        name: 'RECEPTIONIST',
      },
    },
    update: {
      description: 'Reception staff',
    },
    create: {
      hospitalId: hospital.id,
      name: 'RECEPTIONIST',
      description: 'Reception staff',
    },
  });

  await syncGlobalPermissionCatalogue(prisma);

  for (const entry of GLOBAL_PERMISSION_CATALOGUE) {
    const permission = await prisma.permission.findUniqueOrThrow({
      where: { name: entry.name },
    });
    await grantPermission(role.id, permission.id);
  }

  const receptionistPermissionNames = [
    'patients:read',
    'patients:create',
    'patients:update',
    'opd:read',
    'opd:manage',
    'scheduling:read',
    'billing:read',
    'payments:read',
  ];

  for (const permissionName of receptionistPermissionNames) {
    const permission = await prisma.permission.findUnique({
      where: { name: permissionName },
    });
    if (permission) {
      await grantPermission(receptionistRole.id, permission.id);
    }
  }

  const demoPassword = requireSeedAdminPassword();
  const passwordHash = await bcrypt.hash(demoPassword, 12);

  await prisma.user.upsert({
    where: {
      hospitalId_email: {
        hospitalId: hospital.id,
        email: 'admin@test.com',
      },
    },
    update: {
      roleId: role.id,
      name: 'Demo Admin',
      passwordHash,
      status: 'ACTIVE',
    },
    create: {
      hospitalId: hospital.id,
      roleId: role.id,
      email: 'admin@test.com',
      name: 'Demo Admin',
      passwordHash,
      status: 'ACTIVE',
    },
  });

  const bootstrapResult = await bootstrapHospitalRoleCatalogue(prisma, hospital.id);

  await bootstrapPlanCatalogue(prisma);
  await ensureDemoHospitalStarterPlan(prisma, hospital.id, hospital.code);

  // DEVELOPMENT FIXTURE ONLY — not a complete WHO ICD-10 catalogue.
  await upsertDevelopmentIcd10Fixture(prisma);

  console.log('Development seed complete');
  console.log({
    hospitalId: hospital.id,
    hospitalCode: hospital.code,
    adminRoleId: role.id,
    receptionistRoleId: receptionistRole.id,
    demoAdminEmail: 'admin@test.com',
    bootstrapCreatedRoles: bootstrapResult.createdRoleNames,
    bootstrapSkippedRoles: bootstrapResult.skippedExistingRoleNames,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
