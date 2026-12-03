import { PrismaClient } from '@prisma/client';
import { ALL_FEATURE_KEYS, FeatureKey } from './feature-keys';

export const PLAN_CODES = {
  STARTER: 'STARTER',
  GROWTH: 'GROWTH',
  PRO: 'PRO',
} as const;

export type CommercialPlanCode = (typeof PLAN_CODES)[keyof typeof PLAN_CODES];

export const COMMERCIAL_PLAN_CODES: readonly CommercialPlanCode[] = [
  PLAN_CODES.STARTER,
  PLAN_CODES.GROWTH,
  PLAN_CODES.PRO,
];

const LEGACY_PLAN_CODES = {
  BASIC: 'BASIC',
  PROFESSIONAL: 'PROFESSIONAL',
  ENTERPRISE: 'ENTERPRISE',
} as const;

export function isCommercialPlanCode(code: string): code is CommercialPlanCode {
  return (COMMERCIAL_PLAN_CODES as readonly string[]).includes(code);
}

export function isLegacyPlanCode(code: string): boolean {
  return (
    code === LEGACY_PLAN_CODES.BASIC ||
    code === LEGACY_PLAN_CODES.PROFESSIONAL ||
    code === LEGACY_PLAN_CODES.ENTERPRISE
  );
}

/** Former BASIC tier — unchanged feature membership. */
const STARTER_FEATURES: FeatureKey[] = [
  FeatureKey.SCHEDULING,
  FeatureKey.BILLING,
  FeatureKey.CLINICAL,
  FeatureKey.ATTENDANCE,
  FeatureKey.OPD,
];

/** Former PROFESSIONAL tier — unchanged feature membership. */
const GROWTH_FEATURES: FeatureKey[] = [
  ...STARTER_FEATURES,
  FeatureKey.PHARMACY,
  FeatureKey.DIAGNOSTICS,
  FeatureKey.REPORTING,
  FeatureKey.INSURANCE,
  FeatureKey.IPD,
  FeatureKey.EMERGENCY,
  FeatureKey.PATIENT_ENGAGEMENT,
];

/** Former ENTERPRISE tier — all catalogue feature keys. */
const PRO_FEATURES: FeatureKey[] = [...ALL_FEATURE_KEYS];

export type PlanCatalogueIds = {
  starterId: string;
  growthId: string;
  proId: string;
};

export async function bootstrapPlanCatalogue(
  prisma: PrismaClient,
): Promise<PlanCatalogueIds> {
  const starter = await prisma.plan.upsert({
    where: { code: PLAN_CODES.STARTER },
    update: {
      name: 'Starter',
      description: 'Core OPD, billing, clinical, scheduling, and attendance',
      isActive: true,
    },
    create: {
      code: PLAN_CODES.STARTER,
      name: 'Starter',
      description: 'Core OPD, billing, clinical, scheduling, and attendance',
      isActive: true,
    },
  });

  const growth = await prisma.plan.upsert({
    where: { code: PLAN_CODES.GROWTH },
    update: {
      name: 'Growth',
      description:
        'Adds pharmacy, diagnostics, reporting, insurance, IPD, emergency, and patient engagement',
      isActive: true,
    },
    create: {
      code: PLAN_CODES.GROWTH,
      name: 'Growth',
      description:
        'Adds pharmacy, diagnostics, reporting, insurance, IPD, emergency, and patient engagement',
      isActive: true,
    },
  });

  const pro = await prisma.plan.upsert({
    where: { code: PLAN_CODES.PRO },
    update: {
      name: 'Pro',
      description: 'All MediOS modules including portal, surgery, and ABDM',
      isActive: true,
    },
    create: {
      code: PLAN_CODES.PRO,
      name: 'Pro',
      description: 'All MediOS modules including portal, surgery, and ABDM',
      isActive: true,
    },
  });

  await syncPlanFeatures(prisma, starter.id, STARTER_FEATURES);
  await syncPlanFeatures(prisma, growth.id, GROWTH_FEATURES);
  await syncPlanFeatures(prisma, pro.id, PRO_FEATURES);

  await softDeactivateLegacyPlans(prisma);

  return {
    starterId: starter.id,
    growthId: growth.id,
    proId: pro.id,
  };
}

async function softDeactivateLegacyPlans(prisma: PrismaClient): Promise<void> {
  const basic = await prisma.plan.upsert({
    where: { code: LEGACY_PLAN_CODES.BASIC },
    update: {
      name: 'Basic (legacy)',
      isActive: false,
    },
    create: {
      code: LEGACY_PLAN_CODES.BASIC,
      name: 'Basic (legacy)',
      description: 'Retired catalogue plan — use STARTER',
      isActive: false,
    },
  });

  const professional = await prisma.plan.upsert({
    where: { code: LEGACY_PLAN_CODES.PROFESSIONAL },
    update: {
      name: 'Professional (legacy)',
      isActive: false,
    },
    create: {
      code: LEGACY_PLAN_CODES.PROFESSIONAL,
      name: 'Professional (legacy)',
      description: 'Retired catalogue plan — use GROWTH',
      isActive: false,
    },
  });

  const enterprise = await prisma.plan.upsert({
    where: { code: LEGACY_PLAN_CODES.ENTERPRISE },
    update: {
      name: 'Enterprise (legacy)',
      isActive: false,
    },
    create: {
      code: LEGACY_PLAN_CODES.ENTERPRISE,
      name: 'Enterprise (legacy)',
      description: 'Retired catalogue plan — use PRO',
      isActive: false,
    },
  });

  await syncPlanFeatures(prisma, basic.id, STARTER_FEATURES);
  await syncPlanFeatures(prisma, professional.id, GROWTH_FEATURES);
  await syncPlanFeatures(prisma, enterprise.id, PRO_FEATURES);
}

async function syncPlanFeatures(
  prisma: PrismaClient,
  planId: string,
  enabled: FeatureKey[],
): Promise<void> {
  const enabledSet = new Set(enabled);
  for (const featureKey of ALL_FEATURE_KEYS) {
    await prisma.planFeature.upsert({
      where: {
        planId_featureKey: { planId, featureKey },
      },
      update: { enabled: enabledSet.has(featureKey) },
      create: {
        planId,
        featureKey,
        enabled: enabledSet.has(featureKey),
      },
    });
  }
}

export async function assignHospitalPlan(
  prisma: PrismaClient,
  hospitalId: string,
  planId: string,
  startsAt: Date = new Date(),
): Promise<void> {
  await prisma.hospitalPlan.updateMany({
    where: { hospitalId, isActive: true },
    data: { isActive: false, endsAt: new Date() },
  });

  await prisma.hospitalPlan.create({
    data: {
      hospitalId,
      planId,
      isActive: true,
      startsAt,
      endsAt: null,
    },
  });
}

export async function bootstrapHospitalStarterPlan(
  prisma: PrismaClient,
  hospitalId: string,
): Promise<void> {
  const { starterId } = await bootstrapPlanCatalogue(prisma);
  const existing = await prisma.hospitalPlan.findFirst({
    where: { hospitalId, isActive: true },
  });
  if (existing) {
    return;
  }
  await assignHospitalPlan(prisma, hospitalId, starterId);
}

export async function bootstrapHospitalGrowthPlan(
  prisma: PrismaClient,
  hospitalId: string,
): Promise<void> {
  const { growthId } = await bootstrapPlanCatalogue(prisma);
  const existing = await prisma.hospitalPlan.findFirst({
    where: { hospitalId, isActive: true },
  });
  if (existing) {
    return;
  }
  await assignHospitalPlan(prisma, hospitalId, growthId);
}

/**
 * Ensures the DEMO hospital (code DEMO) has STARTER as its active plan after seed.
 * Does not change active subscriptions on any other hospital.
 */
export async function ensureDemoHospitalStarterPlan(
  prisma: PrismaClient,
  hospitalId: string,
  hospitalCode: string,
): Promise<void> {
  if (hospitalCode !== 'DEMO') {
    return;
  }

  const { starterId } = await bootstrapPlanCatalogue(prisma);

  const active = await prisma.hospitalPlan.findFirst({
    where: { hospitalId, isActive: true },
    include: { plan: { select: { code: true } } },
    orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
  });

  if (active?.plan.code === PLAN_CODES.STARTER) {
    return;
  }

  await assignHospitalPlan(prisma, hospitalId, starterId);
}