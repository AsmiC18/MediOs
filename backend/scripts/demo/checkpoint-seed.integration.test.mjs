import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import {
  assertLocalDemoTarget,
  assertExistingPreserved,
  buildCheckpointFixture,
  insertCheckpointRows,
  snapshotExisting,
} from './checkpoint-fixture.mjs';

test(
  'PostgreSQL seed preserves existing rows and live edits on rerun, and rolls back collisions',
  { skip: process.env.REQUIRE_TEST_DATABASE !== 'true', timeout: 60000 },
  async () => {
    const target = assertLocalDemoTarget(process.env.DATABASE_URL, {
      allowTest: true,
      nodeEnv: 'test',
    });
    assert.equal(
      target.database,
      'medios_test',
      'Integration verification must use the isolated test database.',
    );
    const prisma = new PrismaClient();
    const rollback = new Error('Intentional checkpoint test rollback');
    try {
      await assert.rejects(
        prisma.$transaction(
          async (tx) => {
            const hospital = await tx.hospital.create({
              data: {
                code: `CHECKPOINT-TEST-${Date.now()}`,
                name: 'Isolated checkpoint seed verification',
              },
            });
            const roles = {};
            for (const name of [
              'ADMIN',
              'DOCTOR',
              'NURSE',
              'RECEPTIONIST',
              'PHARMACIST',
            ])
              roles[name] = (
                await tx.role.create({
                  data: { hospitalId: hospital.id, name },
                })
              ).id;
            const sentinel = await tx.user.create({
              data: {
                hospitalId: hospital.id,
                roleId: roles.ADMIN,
                name: 'Existing sentinel',
                email: 'sentinel@example.test',
                passwordHash: 'never-change-this-hash',
                status: 'INACTIVE',
              },
            });
            const before = await snapshotExisting(tx);
            const fixture = buildCheckpointFixture({
              hospitalId: hospital.id,
              roles,
              passwordHash: 'new-fixture-hash',
              day: '2026-12-19',
              now: new Date('2026-12-19T07:00:00Z'),
            });
            const first = await insertCheckpointRows(tx, fixture.rows);
            assert.equal(first.created.user, 8);
            assert.ok(await assertExistingPreserved(tx, before));
            const appointmentId = fixture.summary.live.rescheduleAppointmentId;
            await tx.appointment.update({
              where: { id: appointmentId },
              data: { status: 'COMPLETED', notes: 'Live demonstration edit' },
            });
            const beforeSecond = await snapshotExisting(tx);
            assert.deepEqual(
              (await insertCheckpointRows(tx, fixture.rows)).created,
              {},
            );
            await assertExistingPreserved(tx, beforeSecond);
            assert.equal(
              (
                await tx.appointment.findUnique({
                  where: { id: appointmentId },
                })
              ).notes,
              'Live demonstration edit',
            );
            assert.equal(
              (await tx.user.findUnique({ where: { id: sentinel.id } }))
                .passwordHash,
              'never-change-this-hash',
            );
            // A conflicting natural key must fail rather than update the old record.
            const presenter = fixture.rows.find((row) => row.model === 'user');
            await assert.rejects(
              insertCheckpointRows(tx, [
                {
                  ...presenter,
                  data: {
                    ...presenter.data,
                    id: '00000000-0000-4000-a000-000000000001',
                  },
                },
              ]),
            );
            throw rollback;
          },
          { maxWait: 10000, timeout: 55000 },
        ),
        (error) => error === rollback,
      );
    } finally {
      await prisma.$disconnect();
    }
  },
);
