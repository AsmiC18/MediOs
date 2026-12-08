import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

try {
  const plans = await prisma.plan.findMany({
    orderBy: { code: 'asc' },
    include: {
      _count: { select: { hospitalPlans: true } },
      hospitalPlans: {
        where: { isActive: true },
        select: {
          hospital: { select: { code: true } },
        },
      },
    },
  });
  console.log(
    JSON.stringify(
      plans.map((p) => ({
        code: p.code,
        isActive: p.isActive,
        hospitalPlanCount: p._count.hospitalPlans,
        activeHospitals: p.hospitalPlans.map((h) => h.hospital.code),
      })),
      null,
      2,
    ),
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}