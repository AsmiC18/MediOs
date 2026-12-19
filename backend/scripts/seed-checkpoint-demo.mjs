import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { DateTime } from 'luxon';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertLocalDemoTarget,
  buildCheckpointFixture,
  snapshotExisting,
  assertExistingPreserved,
  insertCheckpointRows,
} from './demo/checkpoint-fixture.mjs';

async function main() {
  const target = assertLocalDemoTarget(process.env.DATABASE_URL);
  const checkOnly = process.argv.includes('--check');
  if (process.argv.slice(2).some((argument) => argument !== '--check'))
    throw new Error(
      'Only --check is supported. Set DEMO_SEED_DATE for a different demo date.',
    );
  const day =
    process.env.DEMO_SEED_DATE ||
    DateTime.now().setZone('Asia/Kolkata').toISODate();
  const password =
    process.env.DEMO_SEED_PASSWORD || process.env.SEED_ADMIN_PASSWORD;
  if (!checkOnly && (!password || password.length < 12))
    throw new Error(
      'Set DEMO_SEED_PASSWORD or SEED_ADMIN_PASSWORD to at least 12 characters for new demo accounts. Existing passwords are never reset.',
    );
  const passwordHash = checkOnly
    ? 'unused-read-only-check'
    : await bcrypt.hash(password, 12);
  const prisma = new PrismaClient();
  try {
    const [database] =
      await prisma.$queryRaw`SELECT current_database() AS name`;
    if (database.name !== target.database)
      throw new Error(
        'Connected database does not match the local demo target.',
      );
    const hospital = await prisma.hospital.findUnique({
      where: { code: 'DEMO' },
    });
    if (!hospital)
      throw new Error(
        'The existing DEMO hospital is required. This seed does not create or update hospitals.',
      );
    const roleRows = await prisma.role.findMany({
      where: { hospitalId: hospital.id },
      select: { id: true, name: true },
    });
    const roles = Object.fromEntries(
      roleRows.map((role) => [role.name, role.id]),
    );
    const now = new Date();
    const plan = await prisma.hospitalPlan.findFirst({
      where: {
        hospitalId: hospital.id,
        isActive: true,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        plan: { isActive: true },
      },
      orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
      include: { plan: { include: { features: true } } },
    });
    const enabled = new Set(
      plan?.plan.features
        .filter((feature) => feature.enabled)
        .map((feature) => feature.featureKey) || [],
    );
    for (const feature of ['SCHEDULING', 'ATTENDANCE', 'IPD', 'EMERGENCY'])
      if (!enabled.has(feature))
        throw new Error(
          `Existing hospital plan does not enable ${feature}. No plan settings were changed.`,
        );
    const toggles = await prisma.hospitalDepartmentToggle.findMany({
      where: {
        hospitalId: hospital.id,
        departmentKey: { in: ['IPD', 'EMERGENCY'] },
        enabled: false,
      },
    });
    if (toggles.length)
      throw new Error(
        'IPD or Emergency is disabled in hospital settings. No settings were changed.',
      );

    const result = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'checkpoint-demo:' + hospital.id}))`;
        const numbers = await tx.ipdAdmission.findMany({
          where: { hospitalId: hospital.id },
          select: { admissionNumber: true },
        });
        const admissionNumberStart =
          numbers.reduce(
            (highest, row) =>
              /^ADM-\d+$/.test(row.admissionNumber)
                ? Math.max(highest, Number(row.admissionNumber.slice(4)))
                : highest,
            0,
          ) + 1;
        const fixture = buildCheckpointFixture({
          hospitalId: hospital.id,
          roles,
          passwordHash,
          day,
          now,
          admissionNumberStart,
        });
        if (checkOnly) return { summary: fixture.summary, checkOnly: true };
        const before = await snapshotExisting(tx);
        const changes = await insertCheckpointRows(tx, fixture.rows);
        const existingRowsVerified = await assertExistingPreserved(tx, before);
        return { summary: fixture.summary, changes, existingRowsVerified };
      },
      { maxWait: 10000, timeout: 60000 },
    );

    const branchId = result.summary.branchId;
    const [
      branch,
      staff,
      patients,
      appointments,
      beds,
      admissions,
      emergency,
      attendance,
      presenters,
    ] = await Promise.all([
      prisma.branch.findUnique({
        where: { id: branchId },
        select: { id: true, name: true },
      }),
      prisma.user.count({ where: { branchId } }),
      prisma.patient.count({ where: { branchId } }),
      prisma.appointment.count({ where: { branchId } }),
      prisma.ipdBed.count({ where: { branchId } }),
      prisma.ipdAdmission.count({ where: { branchId } }),
      prisma.emergencyVisit.count({ where: { branchId } }),
      prisma.attendance.count({ where: { branchId } }),
      prisma.user.findMany({
        where: {
          branchId,
          email: {
            in: [result.summary.presenterEmail, result.summary.backupEmail],
          },
        },
        select: {
          email: true,
          attendances: {
            where: {
              date: new Date(`${result.summary.attendanceDate}T00:00:00Z`),
            },
            select: { clockIn: true, clockOut: true },
          },
        },
      }),
    ]);
    result.actual = {
      branch,
      staff,
      patients,
      appointments,
      beds,
      admissions,
      emergency,
      attendance,
      presenterAttendance: presenters.map((presenter) => ({
        email: presenter.email,
        readyForLiveClockIn: presenter.attendances.length === 0,
      })),
    };
    result.database = target;
    result.passwordSource = process.env.DEMO_SEED_PASSWORD
      ? 'DEMO_SEED_PASSWORD (new accounts only)'
      : 'SEED_ADMIN_PASSWORD (new accounts only)';
    if (!checkOnly) {
      const directory = resolve(
        fileURLToPath(new URL('../var/demo/', import.meta.url)),
      );
      await mkdir(directory, { recursive: true });
      await writeFile(
        resolve(directory, `checkpoint-${day}.json`),
        JSON.stringify(result, null, 2),
      );
    }
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(`Checkpoint demo seed stopped: ${error.message}`);
  process.exitCode = 1;
});
