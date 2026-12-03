import { FeatureKey } from './feature-keys';
import {
  COMMERCIAL_PLAN_CODES,
  isCommercialPlanCode,
  isLegacyPlanCode,
  PLAN_CODES,
} from './plan-bootstrap.util';

const STARTER_FEATURES = [
  FeatureKey.SCHEDULING,
  FeatureKey.BILLING,
  FeatureKey.CLINICAL,
  FeatureKey.ATTENDANCE,
  FeatureKey.OPD,
];

const GROWTH_EXTRA = [
  FeatureKey.PHARMACY,
  FeatureKey.DIAGNOSTICS,
  FeatureKey.REPORTING,
  FeatureKey.INSURANCE,
  FeatureKey.IPD,
  FeatureKey.EMERGENCY,
  FeatureKey.PATIENT_ENGAGEMENT,
];

const PRO_ONLY = [
  FeatureKey.PATIENT_PORTAL,
  FeatureKey.SURGERY,
  FeatureKey.ABDM,
];

describe('plan-bootstrap commercial catalogue', () => {
  it('exports only STARTER, GROWTH and PRO as commercial codes', () => {
    expect(COMMERCIAL_PLAN_CODES).toEqual([
      PLAN_CODES.STARTER,
      PLAN_CODES.GROWTH,
      PLAN_CODES.PRO,
    ]);
    expect(isCommercialPlanCode('STARTER')).toBe(true);
    expect(isCommercialPlanCode('ENTERPRISE')).toBe(false);
    expect(isLegacyPlanCode('ENTERPRISE')).toBe(true);
    expect(isLegacyPlanCode('STARTER')).toBe(false);
  });

  it('documents STARTER tier as former BASIC feature set', () => {
    expect(STARTER_FEATURES).toHaveLength(5);
    expect(GROWTH_EXTRA.every((k) => !STARTER_FEATURES.includes(k))).toBe(true);
  });

  it('documents GROWTH tier as STARTER plus former PROFESSIONAL add-ons', () => {
    const growthSet = new Set([...STARTER_FEATURES, ...GROWTH_EXTRA]);
    expect(growthSet.size).toBe(STARTER_FEATURES.length + GROWTH_EXTRA.length);
    expect(PRO_ONLY.every((k) => !growthSet.has(k))).toBe(true);
  });

  it('documents PRO tier as full catalogue including enterprise-only modules', () => {
    const proSet = new Set([
      ...STARTER_FEATURES,
      ...GROWTH_EXTRA,
      ...PRO_ONLY,
    ]);
    expect(PRO_ONLY.every((k) => proSet.has(k))).toBe(true);
  });
});