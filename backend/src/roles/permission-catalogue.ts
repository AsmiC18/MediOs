import { PrismaClient } from '@prisma/client';

export type PermissionCatalogueEntry = Readonly<{
  name: string;
  description: string;
}>;

const DOMAIN_PERMISSION_CATALOGUE: readonly PermissionCatalogueEntry[] = [
  { name: 'patients:read', description: 'View patient records' },
  { name: 'patients:create', description: 'Create patient records' },
  { name: 'patients:update', description: 'Update patient records' },
  {
    name: 'patients:engagement:read',
    description: 'Read patient engagement and NPS',
  },
  {
    name: 'patients:engagement:manage',
    description: 'Manage patient engagement actions and win-back',
  },
  {
    name: 'abdm:read',
    description: 'View ABDM configuration and ABHA linkage',
  },
  {
    name: 'abdm:manage',
    description: 'Manage ABDM configuration, HPR and ABHA linkage',
  },
  {
    name: 'abdm:consent:read',
    description: 'View ABDM consent records and audit logs',
  },
  {
    name: 'abdm:consent:manage',
    description: 'Create and manage ABDM consent records',
  },
  { name: 'opd:read', description: 'View OPD queue entries' },
  {
    name: 'opd:manage',
    description: 'Manage OPD queue check-in and workflow',
  },
  { name: 'ipd:read', description: 'View IPD beds and admissions' },
  {
    name: 'ipd:manage',
    description: 'Manage IPD beds, admissions, transfers, and discharge',
  },
  {
    name: 'clinical:read',
    description: 'View clinical encounters and records',
  },
  {
    name: 'clinical:manage',
    description: 'Create and manage clinical encounters and records',
  },
  {
    name: 'clinical:safety_override',
    description:
      'Override blocking prescription safety findings with documented reason',
  },
  {
    name: 'diagnostics:read',
    description: 'View diagnostic orders and results',
  },
  {
    name: 'diagnostics:manage',
    description: 'Create and manage diagnostic orders and results',
  },
  {
    name: 'diagnostics:verify',
    description: 'Verify diagnostic results entered by another user',
  },
  {
    name: 'emergency:read',
    description: 'View emergency visits and triage records',
  },
  {
    name: 'emergency:manage',
    description: 'Create and manage emergency visits and triage',
  },
  {
    name: 'pharmacy:read',
    description: 'View pharmacy products, stock, and dispensings',
  },
  {
    name: 'pharmacy:manage',
    description: 'Manage pharmacy products, stock, and dispensing',
  },
  {
    name: 'insurance:read',
    description: 'View insurance providers, policies, and claims',
  },
  {
    name: 'insurance:manage',
    description: 'Manage insurance providers, policies, pre-auth, and claims',
  },
  {
    name: 'insurance:preauth:manage',
    description: 'Manage insurance pre-authorizations',
  },
  {
    name: 'insurance:claims:manage',
    description: 'Manage insurance claims lifecycle',
  },
  { name: 'insurance:reports:read', description: 'View insurance reports' },
  {
    name: 'insurance:reports:export',
    description: 'Export insurance reports',
  },
  {
    name: 'surgery:read',
    description: 'View surgery requests, schedules, and records',
  },
  {
    name: 'surgery:manage',
    description: 'Manage surgery requests, scheduling, and records',
  },
];

const PHASE1_PERMISSION_CATALOGUE: readonly PermissionCatalogueEntry[] = [
  { name: 'billing:read', description: 'View invoices and billing records' },
  { name: 'billing:manage', description: 'Create and update invoices' },
  { name: 'payments:read', description: 'View payment records' },
  { name: 'payments:manage', description: 'Initiate and manage payments' },
  { name: 'refunds:read', description: 'View refund records' },
  { name: 'refunds:manage', description: 'Initiate and manage refunds' },
  {
    name: 'refunds:approve',
    description: 'Approve or reject refund requests',
  },
  {
    name: 'scheduling:read',
    description: 'View scheduling resources and appointments',
  },
  {
    name: 'scheduling:manage',
    description: 'Manage scheduling resources and appointments',
  },
  { name: 'attendance:read', description: 'View attendance records' },
  {
    name: 'attendance:manage',
    description: 'Manage attendance clock events',
  },
  {
    name: 'attendance:export',
    description: 'Export payroll-ready attendance summaries',
  },
  { name: 'roster:read', description: 'View roster entries' },
  { name: 'roster:manage', description: 'Manage roster entries' },
  { name: 'work-schedules:read', description: 'View work schedules' },
  {
    name: 'work-schedules:manage',
    description: 'Manage work schedules',
  },
  { name: 'booking-rules:read', description: 'View booking rules' },
  { name: 'booking-rules:manage', description: 'Manage booking rules' },
  { name: 'leave:read', description: 'View provider leave' },
  { name: 'leave:manage', description: 'Manage provider leave' },
  { name: 'audit:read', description: 'View hospital audit logs' },
  { name: 'audit:export', description: 'Export hospital audit logs' },
  { name: 'reports:read', description: 'View financial and GST reports' },
  {
    name: 'reports:export',
    description: 'Export financial and GST reports',
  },
  {
    name: 'staff-notifications:read',
    description: 'View in-app staff notifications',
  },
  {
    name: 'staff-notifications:manage',
    description: 'Mark staff notifications read',
  },
  {
    name: 'notifications:delivery:read',
    description: 'View internal notification delivery statistics',
  },
  {
    name: 'notifications:delivery:manage',
    description: 'Retry failed email notification delivery',
  },
  { name: 'hospitals:read', description: 'View hospital profile' },
  { name: 'hospitals:manage', description: 'Update hospital profile' },
  {
    name: 'hospitals:razorpay:manage',
    description: 'Manage hospital Razorpay merchant configuration',
  },
  { name: 'branches:read', description: 'View branches' },
  { name: 'branches:manage', description: 'Create and manage branches' },
];

const RBAC_PERMISSION_CATALOGUE: readonly PermissionCatalogueEntry[] = [
  {
    name: 'roles:read',
    description: 'View roles and permission catalogue',
  },
  {
    name: 'roles:manage',
    description: 'Create and manage roles and permissions',
  },
  {
    name: 'users:read',
    description: 'View users for role assignment',
  },
  {
    name: 'users:manage',
    description: 'Assign roles to users',
  },
  {
    name: 'plans:read',
    description: 'View subscription plans and hospital plan assignment',
  },
  {
    name: 'plans:manage',
    description: 'Manage plans and hospital plan assignment',
  },
];

const PATIENT_PRIVACY_PERMISSION_CATALOGUE: readonly PermissionCatalogueEntry[] =
  [
    {
      name: 'patients:privacy:manage',
      description: 'Approve and execute patient privacy erasure',
    },
  ];

/** Canonical global permission catalogue (names are unique). */
export const GLOBAL_PERMISSION_CATALOGUE: readonly PermissionCatalogueEntry[] =
  [
    ...DOMAIN_PERMISSION_CATALOGUE,
    ...PHASE1_PERMISSION_CATALOGUE,
    ...RBAC_PERMISSION_CATALOGUE,
    ...PATIENT_PRIVACY_PERMISSION_CATALOGUE,
  ];

const catalogueNames = new Set(
  GLOBAL_PERMISSION_CATALOGUE.map((entry) => entry.name),
);
if (catalogueNames.size !== GLOBAL_PERMISSION_CATALOGUE.length) {
  throw new Error('GLOBAL_PERMISSION_CATALOGUE contains duplicate names');
}

/** Idempotently upserts every canonical permission by unique name. */
export async function syncGlobalPermissionCatalogue(
  prisma: PrismaClient,
): Promise<void> {
  for (const entry of GLOBAL_PERMISSION_CATALOGUE) {
    await prisma.permission.upsert({
      where: { name: entry.name },
      update: { description: entry.description },
      create: {
        name: entry.name,
        description: entry.description,
      },
    });
  }
}

export type PermissionCatalogueVerificationResult = {
  ok: boolean;
  expectedCount: number;
  matchedCount: number;
  missingNames: string[];
  descriptionMismatches: ReadonlyArray<{
    name: string;
    expected: string;
    actual: string;
  }>;
};

/**
 * Checks that every canonical permission row exists with the expected description.
 * Does not delete or modify the database.
 */
export async function verifyGlobalPermissionCatalogue(
  prisma: PrismaClient,
): Promise<PermissionCatalogueVerificationResult> {
  const catalogueNames = GLOBAL_PERMISSION_CATALOGUE.map((entry) => entry.name);
  const rows = await prisma.permission.findMany({
    where: { name: { in: catalogueNames } },
  });
  const byName = new Map(rows.map((row) => [row.name, row]));

  const missingNames: string[] = [];
  const descriptionMismatches: {
    name: string;
    expected: string;
    actual: string;
  }[] = [];

  for (const entry of GLOBAL_PERMISSION_CATALOGUE) {
    const row = byName.get(entry.name);
    if (!row) {
      missingNames.push(entry.name);
      continue;
    }
    if (row.description !== entry.description) {
      descriptionMismatches.push({
        name: entry.name,
        expected: entry.description,
        actual: row.description ?? '',
      });
    }
  }

  const ok =
    missingNames.length === 0 &&
    descriptionMismatches.length === 0 &&
    rows.length === GLOBAL_PERMISSION_CATALOGUE.length;

  return {
    ok,
    expectedCount: GLOBAL_PERMISSION_CATALOGUE.length,
    matchedCount: rows.length,
    missingNames,
    descriptionMismatches,
  };
}
