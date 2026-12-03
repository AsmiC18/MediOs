import { PrismaClient } from '@prisma/client';
import {
  assignHospitalPlan,
  bootstrapPlanCatalogue,
  ensureDemoHospitalStarterPlan,
  PLAN_CODES,
} from './plan-bootstrap.util';
import { failIfDatabaseUnavailable } from '../test-support/database-integration-test.util';

describe('plan-bootstrap integration', () => {
  const prisma = new PrismaClient();
  let dbAvailable = false;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      return;
    }
    await bootstrapPlanCatalogue(prisma);
  });

  afterAll(async () => {
    if (dbAvailable) {
      await prisma.$disconnect();
    }
  });

  const itDb = (name: string, fn: () => Promise<void>) => {
    it(name, async () => {
      if (!dbAvailable) {
        failIfDatabaseUnavailable(dbAvailable);
        return;
      }
      await fn();
    });
  };

  itDb('ensureDemoHospitalStarterPlan moves DEMO off legacy enterprise only', async () => {
    const demo = await prisma.hospital.upsert({
      where: { code: 'DEMO' },
      update: { name: 'MediOS Demo Hospital' },
      create: { code: 'DEMO', name: 'MediOS Demo Hospital' },
    });

    const other = await prisma.hospital.create({
      data: { code: `OTH-${runId}`, name: `Other ${runId}` },
    });

    const { proId } = await bootstrapPlanCatalogue(prisma);
    const legacyEnterprise = await prisma.plan.findUniqueOrThrow({
      where: { code: 'ENTERPRISE' },
    });

    await assignHospitalPlan(prisma, demo.id, legacyEnterprise.id);
    await assignHospitalPlan(prisma, other.id, proId);

    await ensureDemoHospitalStarterPlan(prisma, demo.id, demo.code);
    await ensureDemoHospitalStarterPlan(prisma, other.id, other.code);

    const demoPlan = await prisma.hospitalPlan.findFirst({
      where: { hospitalId: demo.id, isActive: true },
      include: { plan: true },
    });
    const otherPlan = await prisma.hospitalPlan.findFirst({
      where: { hospitalId: other.id, isActive: true },
      include: { plan: true },
    });

    expect(demoPlan?.plan.code).toBe(PLAN_CODES.STARTER);
    expect(otherPlan?.plan.code).toBe(PLAN_CODES.PRO);
  });

  itDb('ensureDemoHospitalStarterPlan is idempotent when DEMO already on STARTER', async () => {
    const demo = await prisma.hospital.findUniqueOrThrow({
      where: { code: 'DEMO' },
    });
    await ensureDemoHospitalStarterPlan(prisma, demo.id, demo.code);
    const activeBefore = await prisma.hospitalPlan.count({
      where: { hospitalId: demo.id, isActive: true },
    });
    await ensureDemoHospitalStarterPlan(prisma, demo.id, demo.code);
    const activeAfter = await prisma.hospitalPlan.count({
      where: { hospitalId: demo.id, isActive: true },
    });
    expect(activeAfter).toBe(activeBefore);
    expect(activeAfter).toBe(1);
  });
});