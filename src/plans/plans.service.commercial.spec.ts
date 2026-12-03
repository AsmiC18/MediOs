import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PlansService } from './plans.service';
import { FeatureGateService } from './feature-gate.service';
import { PLAN_CODES } from './plan-bootstrap.util';

describe('PlansService commercial plan guards', () => {
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const featureGate = { resolvePlan: jest.fn() } as unknown as FeatureGateService;

  it('listPlans returns only active commercial plans', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = { plan: { findMany, findUnique: jest.fn(), create: jest.fn() } };
    const service = new PlansService(prisma as never, audit as never, featureGate);

    await service.listPlans();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          code: { in: [PLAN_CODES.STARTER, PLAN_CODES.GROWTH, PLAN_CODES.PRO] },
          isActive: true,
        },
      }),
    );
  });

  it('createPlan rejects non-commercial codes', async () => {
    const prisma = { plan: { create: jest.fn() } };
    const service = new PlansService(prisma as never, audit as never, featureGate);

    await expect(
      service.createPlan(
        { sub: 'u1', hospitalId: 'h1' },
        { code: 'ENTERPRISE', name: 'X' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.plan.create).not.toHaveBeenCalled();
  });

  it('assignHospitalPlan rejects inactive legacy plans', async () => {
    const legacyPlan = {
      id: 'legacy-id',
      code: 'ENTERPRISE',
      isActive: false,
    };
    const prisma = {
      plan: { findUnique: jest.fn().mockResolvedValue(legacyPlan) },
      hospitalPlan: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new PlansService(prisma as never, audit as never, featureGate);

    await expect(
      service.assignHospitalPlan(
        { sub: 'u1', hospitalId: 'h1' },
        'h1',
        { planId: legacyPlan.id },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});