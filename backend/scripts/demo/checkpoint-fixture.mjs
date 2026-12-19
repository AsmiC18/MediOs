import { createHash } from 'node:crypto';
import { DateTime } from 'luxon';

export const FIXTURE_VERSION = 'medios-checkpoint-v1';
export const FIXTURE_MODELS = [
  'workSchedule',
  'branch',
  'user',
  'patient',
  'resource',
  'rosterEntry',
  'appointment',
  'appointmentResource',
  'attendance',
  'ipdBed',
  'ipdAdmission',
  'ipdBedAssignment',
  'clinicalEncounter',
  'emergencyVisit',
  'triageRecord',
  'auditLog',
];

export function assertLocalDemoTarget(
  databaseUrl,
  { allowTest = false, nodeEnv = process.env.NODE_ENV } = {},
) {
  if (nodeEnv === 'production')
    throw new Error('Demo seeding is disabled in production.');
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('A valid local DATABASE_URL is required.');
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.port !== '5433' ||
    !['medios', ...(allowTest ? ['medios_test'] : [])].includes(database)
  ) {
    throw new Error(
      'This seed only supports the local medios database on port 5433.',
    );
  }
  return { host: url.hostname, port: url.port, database };
}

export function checkpointIds(hospitalId, day) {
  return (key) => {
    const hex = createHash('sha256')
      .update(`${FIXTURE_VERSION}:${hospitalId}:${day}:${key}`)
      .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  };
}

export function buildCheckpointFixture({
  hospitalId,
  roles,
  passwordHash,
  day,
  now = new Date(),
  admissionNumberStart = 1,
}) {
  const localDay = DateTime.fromISO(day, { zone: 'Asia/Kolkata' });
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !localDay.isValid ||
    localDay.toISODate() !== day
  )
    throw new Error('Demo date must be a valid YYYY-MM-DD date.');
  for (const role of ['ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST', 'PHARMACIST'])
    if (!roles[role])
      throw new Error(`Required existing role is missing: ${role}`);
  const id = checkpointIds(hospitalId, day);
  const codeDate = day.replaceAll('-', '');
  const marker = `Fictional checkpoint demo ${day}; no real patient or staff data.`;
  const branchId = id('branch');
  const at = (time, offset = 0) =>
    localDay
      .plus({ days: offset })
      .set({ hour: Number(time.slice(0, 2)), minute: Number(time.slice(3, 5)) })
      .toJSDate();
  const current = DateTime.fromJSDate(now).setZone('Asia/Kolkata');
  const anchor =
    current.toISODate() === day ? current : localDay.set({ hour: 12 });
  const ago = (minutes) => anchor.minus({ minutes }).toJSDate();
  const attendanceDay =
    current.toISODate() === day
      ? DateTime.fromJSDate(now).toUTC().toISODate()
      : day;
  const attendanceDate = DateTime.fromISO(attendanceDay, {
    zone: 'UTC',
  }).toJSDate();
  const rows = [];
  const add = (model, key, data) => {
    const row = { id: id(key), ...data };
    rows.push({ model, data: row });
    return row;
  };
  const scoped = { hospitalId, branchId };
  const schedule = add('workSchedule', 'schedule', {
    hospitalId,
    workStartTime: '08:00',
    workEndTime: '20:00',
    timezone: 'Asia/Kolkata',
  });
  add('branch', 'branch', {
    hospitalId,
    name: `Checkpoint Demo · ${day}`,
    code: `CHECKPOINT-${codeDate}`,
    address: marker,
    isActive: true,
    workScheduleId: schedule.id,
  });

  const people = [
    ['presenter', 'Checkpoint Demo Presenter', 'ADMIN'],
    ['backup', 'Checkpoint Backup Presenter', 'ADMIN'],
    ['doctor-a', 'Checkpoint Dr Aditi Rao', 'DOCTOR'],
    ['doctor-b', 'Checkpoint Dr Arjun Sen', 'DOCTOR'],
    ['nurse-a', 'Checkpoint Nurse Kavya Iyer', 'NURSE'],
    ['nurse-b', 'Checkpoint Nurse Dev Patel', 'NURSE'],
    ['reception', 'Checkpoint Reception Riya Shah', 'RECEPTIONIST'],
    ['pharmacy', 'Checkpoint Pharmacist Asha Nair', 'PHARMACIST'],
  ];
  const staff = Object.fromEntries(
    people.map(([key, name, role]) => [
      key,
      add('user', `staff:${key}`, {
        ...scoped,
        roleId: roles[role],
        name,
        email: `checkpoint.${codeDate}.${key}@example.test`,
        passwordHash,
        status: key === 'pharmacy' ? 'INACTIVE' : 'ACTIVE',
      }),
    ]),
  );
  const patientNames = [
    ['Asha', 'Patel'],
    ['Rohan', 'Mehta'],
    ['Meera', 'Iyer'],
    ['Vikram', 'Rao'],
    ['Nisha', 'Shah'],
    ['Arun', 'Nair'],
    ['Priya', 'Sen'],
    ['Kiran', 'Das'],
    ['Leela', 'Kapoor'],
    ['Neel', 'Verma'],
    ['Tara', 'Menon'],
    ['Anil', 'Joshi'],
  ];
  const patients = patientNames.map(([firstName, lastName], index) =>
    add('patient', `patient:${index}`, {
      ...scoped,
      firstName,
      lastName: `${lastName} [Demo]`,
      phone: `+918${codeDate.slice(2)}${String(index + 1).padStart(3, '0')}`,
      email: `checkpoint.${codeDate}.patient${index + 1}@example.test`,
      dateOfBirth: new Date(`${1980 + index * 2}-06-15T00:00:00Z`),
      gender: index % 2 ? 'MALE' : 'FEMALE',
      allergies: index === 0 ? ['Latex'] : index === 2 ? ['Penicillin'] : [],
      chronicConditions:
        index === 1 ? ['Hypertension'] : index === 2 ? ['Diabetes'] : [],
      emergencyContacts: [
        {
          name: `Fictional contact ${index + 1}`,
          phone: '0000000000',
          relationship: 'Demo contact',
        },
      ],
    }),
  );
  const resources = [
    add('resource', 'doctor-resource-a', {
      ...scoped,
      userId: staff['doctor-a'].id,
      name: 'Checkpoint Dr Aditi Rao',
      type: 'DOCTOR',
      description: marker,
    }),
    add('resource', 'doctor-resource-b', {
      ...scoped,
      userId: staff['doctor-b'].id,
      name: 'Checkpoint Dr Arjun Sen',
      type: 'DOCTOR',
      description: marker,
    }),
    add('resource', 'room-a', {
      ...scoped,
      name: 'Checkpoint Consultation Room 1',
      type: 'ROOM',
      description: marker,
    }),
    add('resource', 'room-b', {
      ...scoped,
      name: 'Checkpoint Consultation Room 2',
      type: 'ROOM',
      description: marker,
    }),
  ];
  for (const offset of [0, 1, 2])
    for (const doctor of ['doctor-a', 'doctor-b'])
      add('rosterEntry', `roster:${doctor}:${offset}`, {
        ...scoped,
        userId: staff[doctor].id,
        date: new Date(
          `${localDay.plus({ days: offset }).toISODate()}T00:00:00Z`,
        ),
        shiftStartTime: '08:00',
        shiftEndTime: '20:00',
        notes: marker,
      });
  const appointmentSpecs = [
    [
      6,
      0,
      '14:00',
      '14:30',
      0,
      'SCHEDULED',
      'Live demo: reschedule this appointment',
    ],
    [
      7,
      1,
      '15:00',
      '15:30',
      0,
      'SCHEDULED',
      'Live demo: mark completed or no-show',
    ],
    [5, 0, '16:00', '16:30', 0, 'SCHEDULED', 'Live demo: OPD check-in'],
    [
      4,
      1,
      '17:00',
      '17:30',
      0,
      'SCHEDULED',
      'Live demo: cancel this appointment',
    ],
    [10, 0, '10:00', '10:30', -1, 'COMPLETED', 'Demo: completed consultation'],
    [11, 1, '11:00', '11:30', -1, 'NO_SHOW', 'Demo: patient did not attend'],
    [5, 1, '12:00', '12:30', 0, 'CANCELLED', 'Demo: cancelled appointment'],
    [6, 0, '10:00', '10:30', 1, 'SCHEDULED', 'Demo: next-day follow-up'],
    [7, 1, '11:00', '11:30', 1, 'SCHEDULED', 'Demo: next-day consultation'],
  ];
  const appointments = appointmentSpecs.map(
    ([patientIndex, doctor, start, end, offset, status, reason], index) => {
      const appointment = add('appointment', `appointment:${index}`, {
        ...scoped,
        patientId: patients[patientIndex].id,
        startAt: at(start, offset),
        endAt: at(end, offset),
        status,
        reason,
        notes: marker,
      });
      for (const resource of [resources[doctor], resources[doctor + 2]])
        rows.push({
          model: 'appointmentResource',
          data: { appointmentId: appointment.id, resourceId: resource.id },
        });
      return appointment;
    },
  );

  // Keep both presenter accounts untouched for a real clock-in/out demonstration.
  const previousDate = new Date(
    Date.parse(`${attendanceDay}T00:00:00Z`) - 86400000,
  );
  const attendanceInstant = (time, previous = false) =>
    DateTime.fromISO(
      `${previous ? previousDate.toISOString().slice(0, 10) : attendanceDay}T${time}`,
      { zone: 'Asia/Kolkata' },
    ).toJSDate();
  for (const [
    key,
    status,
    start,
    end,
    previous,
    lateMinutes,
    earlyLeaveMinutes,
  ] of [
    ['doctor-a', 'PRESENT', '07:55', null, false, 0, 0],
    ['doctor-b', 'LATE', '08:17', null, false, 17, 0],
    ['nurse-b', 'ABSENT', null, null, false, 0, 0],
    ['nurse-a', 'HALF_DAY', '08:00', '12:00', true, 0, 480],
    ['reception', 'PRESENT', '08:00', '20:00', true, 0, 0],
    ['pharmacy', 'PRESENT', '08:00', '20:00', true, 0, 0],
  ])
    add('attendance', `attendance:${key}`, {
      ...scoped,
      userId: staff[key].id,
      date: previous ? previousDate : attendanceDate,
      status,
      clockIn: start ? attendanceInstant(start, previous) : null,
      clockOut: end ? attendanceInstant(end, previous) : null,
      lateMinutes,
      earlyLeaveMinutes,
      notes: marker,
    });

  const bedSpecs = [
    ['General Ward', '101', 'A', 'GENERAL', 'OCCUPIED'],
    ['General Ward', '101', 'B', 'GENERAL', 'OCCUPIED'],
    ['General Ward', '102', 'A', 'GENERAL', 'AVAILABLE'],
    ['General Ward', '102', 'B', 'GENERAL', 'AVAILABLE'],
    ['Private Ward', '201', 'A', 'PRIVATE', 'AVAILABLE'],
    ['Private Ward', '201', 'B', 'PRIVATE', 'AVAILABLE'],
    ['ICU', '301', 'A', 'ICU', 'OCCUPIED'],
    ['ICU', '301', 'B', 'ICU', 'AVAILABLE'],
    ['Isolation Ward', '401', 'A', 'ISOLATION', 'OCCUPIED'],
    ['General Ward', '103', 'A', 'GENERAL', 'MAINTENANCE'],
  ];
  const beds = bedSpecs.map(
    ([wardName, roomNumber, bedNumber, bedType, status], index) =>
      add('ipdBed', `bed:${index}`, {
        ...scoped,
        wardName,
        roomNumber,
        bedNumber,
        bedType,
        status,
        notes: marker,
      }),
  );
  const admissionBeds = [0, 1, 6, 8, null, null];
  const admissions = admissionBeds.map((bedIndex, index) =>
    add('ipdAdmission', `admission:${index}`, {
      ...scoped,
      patientId: patients[index].id,
      admissionNumber: `ADM-${String(admissionNumberStart + index).padStart(6, '0')}`,
      admissionDate: at('10:00', -2),
      status: index === 5 ? 'DISCHARGED' : 'ADMITTED',
      dischargeDate: index === 5 ? at('12:00', -1) : null,
      reason: [
        'Live demo: transfer to an available bed',
        'Live demo: discharge this patient',
        'Demo: ICU monitoring with transfer history',
        'Demo: isolation care',
        'Live demo: allocate a bed',
        'Demo: completed inpatient stay',
      ][index],
      notes: marker,
    }),
  );
  admissionBeds.forEach((bedIndex, index) => {
    if (bedIndex !== null)
      add('ipdBedAssignment', `bed-assignment:${index}`, {
        hospitalId,
        admissionId: admissions[index].id,
        bedId: beds[bedIndex].id,
        assignedAt: at('10:00', index === 2 ? -1 : -2),
        reason: marker,
      });
  });
  add('ipdBedAssignment', 'bed-history:transfer', {
    hospitalId,
    admissionId: admissions[2].id,
    bedId: beds[2].id,
    assignedAt: at('10:00', -2),
    releasedAt: at('10:00', -1),
    reason: 'Demo: transferred from General Ward to ICU',
  });
  add('ipdBedAssignment', 'bed-history:discharged', {
    hospitalId,
    admissionId: admissions[5].id,
    bedId: beds[4].id,
    assignedAt: at('10:00', -2),
    releasedAt: at('12:00', -1),
    reason: 'Demo: discharged; bed released',
  });

  const emergencySpecs = [
    ['ARRIVED', 'NORMAL', 'Live demo: record the initial triage assessment'],
    ['TRIAGED', 'URGENT', 'Live demo: start treatment or escalate triage'],
    ['IN_TREATMENT', 'EMERGENCY', 'Live demo: record treatment outcome'],
    ['DISCHARGED', 'NORMAL', 'Demo: completed emergency assessment'],
  ];
  const emergencies = emergencySpecs.map(
    ([status, priority, chiefComplaint], index) => {
      const arrivalAt = ago(150 + index * 20);
      const assessedAt = new Date(arrivalAt.getTime() + 10 * 60000);
      const treatmentStartedAt = ['IN_TREATMENT', 'DISCHARGED'].includes(status)
        ? new Date(arrivalAt.getTime() + 20 * 60000)
        : null;
      const dispositionAt =
        status === 'DISCHARGED'
          ? new Date(arrivalAt.getTime() + 60 * 60000)
          : null;
      const encounter = add('clinicalEncounter', `encounter:${index}`, {
        ...scoped,
        patientId: patients[index + 8].id,
        providerUserId: staff[index % 2 ? 'doctor-b' : 'doctor-a'].id,
        encounterType: 'EMERGENCY',
        status: status === 'DISCHARGED' ? 'COMPLETED' : 'OPEN',
        startedAt: arrivalAt,
        endedAt: dispositionAt,
      });
      const visit = add('emergencyVisit', `emergency:${index}`, {
        ...scoped,
        patientId: patients[index + 8].id,
        encounterId: encounter.id,
        arrivalAt,
        status,
        priority,
        chiefComplaint,
        notes: marker,
        treatmentStartedAt,
        dispositionAt,
        disposition: status === 'DISCHARGED' ? 'DISCHARGED' : null,
      });
      if (status !== 'ARRIVED')
        add('triageRecord', `triage:${index}`, {
          hospitalId,
          emergencyVisitId: visit.id,
          assessedByUserId: staff['nurse-a'].id,
          assessedAt,
          priority,
          temperature: 37.1,
          heartRate: 82,
          respiratoryRate: 18,
          systolicBp: 120,
          diastolicBp: 80,
          oxygenSaturation: 98,
          painScore: 2,
          consciousness: 'Alert',
          notes: marker,
        });
      return visit;
    },
  );
  add('auditLog', 'seed-audit', {
    hospitalId,
    branchId,
    action: 'DEMO_CHECKPOINT_SEEDED',
    entity: 'DemoFixture',
    entityId: branchId,
    metadata: {
      version: FIXTURE_VERSION,
      date: day,
      fictional: true,
      source: 'Additive local fixture; no external messages or billing jobs',
    },
  });
  return {
    rows,
    summary: {
      version: FIXTURE_VERSION,
      date: day,
      attendanceDate: attendanceDay,
      branchId,
      branchName: `Checkpoint Demo · ${day}`,
      hospitalCode: 'DEMO',
      presenterEmail: staff.presenter.email,
      backupEmail: staff.backup.email,
      live: {
        rescheduleAppointmentId: appointments[0].id,
        statusAppointmentId: appointments[1].id,
        opdAppointmentId: appointments[2].id,
        cancelAppointmentId: appointments[3].id,
        transferAdmissionId: admissions[0].id,
        dischargeAdmissionId: admissions[1].id,
        allocateAdmissionId: admissions[4].id,
        triageVisitId: emergencies[0].id,
        treatmentVisitId: emergencies[1].id,
        outcomeVisitId: emergencies[2].id,
      },
      counts: {
        staff: people.length,
        patients: patients.length,
        resources: resources.length,
        appointments: appointments.length,
        beds: beds.length,
        admissions: admissions.length,
        emergencies: emergencies.length,
        attendanceRecords: 6,
      },
    },
  };
}

const keyFor = ({ model, data }) =>
  model === 'appointmentResource'
    ? {
        appointmentId_resourceId: {
          appointmentId: data.appointmentId,
          resourceId: data.resourceId,
        },
      }
    : { id: data.id };

export async function insertCheckpointRows(tx, rows) {
  const counts = { created: {}, preserved: {} };
  for (const row of rows) {
    const existing = await tx[row.model].findUnique({ where: keyFor(row) });
    if (existing) {
      if (row.data.hospitalId && existing.hospitalId !== row.data.hospitalId)
        throw new Error('Fixture ID collision; nothing was overwritten.');
      counts.preserved[row.model] = (counts.preserved[row.model] || 0) + 1;
    } else {
      await tx[row.model].create({ data: row.data });
      counts.created[row.model] = (counts.created[row.model] || 0) + 1;
    }
  }
  return counts;
}

// Compare every pre-existing row in the affected models, including password hashes,
// without ever printing those values or writing a backup containing secrets.
export async function snapshotExisting(tx) {
  const snapshot = {};
  for (const model of FIXTURE_MODELS)
    snapshot[model] = await tx[model].findMany();
  return snapshot;
}
export async function assertExistingPreserved(tx, snapshot) {
  let verified = 0;
  const identity = (model, data) =>
    model === 'appointmentResource'
      ? `${data.appointmentId}:${data.resourceId}`
      : data.id;
  for (const [model, records] of Object.entries(snapshot)) {
    const currentRows = await tx[model].findMany();
    const currentById = new Map(
      currentRows.map((record) => [
        identity(model, record),
        JSON.stringify(record),
      ]),
    );
    for (const record of records) {
      if (JSON.stringify(record) !== currentById.get(identity(model, record)))
        throw new Error(
          `Pre-existing ${model} record changed during seeding; rolling back.`,
        );
      verified++;
    }
  }
  return verified;
}
