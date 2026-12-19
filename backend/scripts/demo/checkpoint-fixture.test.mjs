import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertLocalDemoTarget,
  buildCheckpointFixture,
  checkpointIds,
  insertCheckpointRows,
} from './checkpoint-fixture.mjs';

const options = {
  hospitalId: 'test-hospital',
  roles: {
    ADMIN: 'admin',
    DOCTOR: 'doctor',
    NURSE: 'nurse',
    RECEPTIONIST: 'reception',
    PHARMACIST: 'pharmacy',
  },
  passwordHash: 'fixture-hash-not-a-password',
  day: '2026-12-19',
  now: new Date('2026-12-19T07:00:00Z'),
};

test('demo seed is restricted to the named local database and disabled in production', () => {
  assert.equal(
    assertLocalDemoTarget('postgresql://user:password@127.0.0.1:5433/medios', {
      nodeEnv: 'development',
    }).database,
    'medios',
  );
  for (const url of [
    'postgresql://user:password@example.com:5433/medios',
    'postgresql://user:password@localhost:5432/medios',
    'postgresql://user:password@localhost:5433/production',
    'postgresql://user:password@localhost:5433/medios_test',
  ])
    assert.throws(() => assertLocalDemoTarget(url));
  assert.throws(() =>
    assertLocalDemoTarget('postgresql://localhost:5433/medios', {
      nodeEnv: 'production',
    }),
  );
});
test('fixture contains the six workflows and leaves both presenters ready for attendance', () => {
  const fixture = buildCheckpointFixture(options);
  assert.deepEqual(fixture.summary.counts, {
    staff: 8,
    patients: 12,
    resources: 4,
    appointments: 9,
    beds: 10,
    admissions: 6,
    emergencies: 4,
    attendanceRecords: 6,
  });
  const users = fixture.rows
    .filter((row) => row.model === 'user')
    .map((row) => row.data);
  const liveUsers = users.filter((user) =>
    ['Checkpoint Demo Presenter', 'Checkpoint Backup Presenter'].includes(
      user.name,
    ),
  );
  const attendance = fixture.rows
    .filter((row) => row.model === 'attendance')
    .map((row) => row.data);
  assert.equal(liveUsers.length, 2);
  assert.equal(
    attendance.some((record) =>
      liveUsers.some((user) => user.id === record.userId),
    ),
    false,
  );
  const beds = fixture.rows.filter((row) => row.model === 'ipdBed');
  assert.equal(beds.filter((row) => row.data.status === 'AVAILABLE').length, 5);
  assert.equal(beds.filter((row) => row.data.status === 'OCCUPIED').length, 4);
  assert.equal(
    fixture.rows.filter(
      (row) => row.model === 'emergencyVisit' && row.data.status === 'ARRIVED',
    ).length,
    1,
  );
  assert.equal(
    fixture.rows.filter(
      (row) => row.model === 'emergencyVisit' && row.data.status === 'TRIAGED',
    ).length,
    1,
  );
});
test('IDs remain stable for reruns and dates/hospitals use separate fixture identities', () => {
  assert.equal(
    checkpointIds('hospital', '2026-12-19')('branch'),
    checkpointIds('hospital', '2026-12-19')('branch'),
  );
  assert.notEqual(
    checkpointIds('hospital', '2026-12-19')('branch'),
    checkpointIds('hospital', '2026-12-20')('branch'),
  );
  assert.notEqual(
    checkpointIds('hospital', '2026-12-19')('branch'),
    checkpointIds('other', '2026-12-19')('branch'),
  );
  assert.throws(() =>
    buildCheckpointFixture({ ...options, day: '2026-02-31' }),
  );
});
test('seed maintains bed occupancy/history and compatible appointment links', () => {
  const { rows } = buildCheckpointFixture({
    ...options,
    admissionNumberStart: 40,
  });
  const beds = rows
    .filter((row) => row.model === 'ipdBed')
    .map((row) => row.data);
  const assignments = rows
    .filter((row) => row.model === 'ipdBedAssignment')
    .map((row) => row.data);
  for (const bed of beds)
    assert.equal(
      assignments.filter(
        (assignment) => assignment.bedId === bed.id && !assignment.releasedAt,
      ).length,
      bed.status === 'OCCUPIED' ? 1 : 0,
    );
  const admissions = rows.filter((row) => row.model === 'ipdAdmission');
  assert.equal(admissions[0].data.admissionNumber, 'ADM-000040');
  assert.ok(
    admissions.every((row) => /^ADM-\d{6}$/.test(row.data.admissionNumber)),
  );
  const appointments = rows
    .filter((row) => row.model === 'appointment')
    .map((row) => row.data);
  for (const appointment of appointments) {
    assert.ok(appointment.endAt > appointment.startAt);
    assert.equal(
      rows.filter(
        (row) =>
          row.model === 'appointmentResource' &&
          row.data.appointmentId === appointment.id,
      ).length,
      2,
    );
  }
});
test('create-only insertion never resets a modified existing fixture row', async () => {
  const store = new Map([
    [
      'existing',
      {
        id: 'existing',
        hospitalId: 'hospital',
        status: 'COMPLETED',
        notes: 'Changed during live demo',
      },
    ],
  ]);
  const tx = {
    appointment: {
      findUnique: async ({ where }) => store.get(where.id),
      create: async ({ data }) => {
        store.set(data.id, data);
        return data;
      },
    },
  };
  const rows = [
    {
      model: 'appointment',
      data: {
        id: 'existing',
        hospitalId: 'hospital',
        status: 'SCHEDULED',
        notes: 'Seed value',
      },
    },
    {
      model: 'appointment',
      data: { id: 'new', hospitalId: 'hospital', status: 'SCHEDULED' },
    },
  ];
  assert.deepEqual(await insertCheckpointRows(tx, rows), {
    created: { appointment: 1 },
    preserved: { appointment: 1 },
  });
  assert.equal(store.get('existing').status, 'COMPLETED');
  assert.equal(store.get('existing').notes, 'Changed during live demo');
  assert.deepEqual(await insertCheckpointRows(tx, rows), {
    created: {},
    preserved: { appointment: 2 },
  });
  await assert.rejects(
    insertCheckpointRows(tx, [
      {
        model: 'appointment',
        data: { id: 'existing', hospitalId: 'other-hospital' },
      },
    ]),
    /collision/,
  );
});
