# Local six-feature checkpoint dataset

The additive checkpoint seed is separate from the standard development seed. **Do not run `prisma:seed` to refresh this demo:** that older script updates the existing DEMO hospital/admin account.

## Current prepared demo

- Database: existing local PostgreSQL 16, `127.0.0.1:5433/medios`.
- Hospital code: `DEMO`.
- Branch: **Checkpoint Demo · 2026-12-19**.
- Presenter: `checkpoint.20261219.presenter@example.test`.
- Backup: `checkpoint.20261219.backup@example.test`.
- Password: the existing local `SEED_ADMIN_PASSWORD` value used when these accounts were created. No password is stored in this guide or seed source. Existing account passwords were not changed.

Both presenters use the existing ADMIN role but are restricted to the new demo branch, so existing test records from other branches do not clutter the walkthrough. Use the original hospital-wide admin to inspect all branches if needed.

### What was added

| Area | Dataset |
| --- | --- |
| Staff | 8 fictional accounts: two presenters, two doctors, two nurses, one receptionist and one inactive pharmacist |
| Patients | 12 fictional profiles, with optional demographics, allergies, chronic conditions and emergency contacts |
| Scheduling | 9 appointments across yesterday/today/tomorrow; two linked doctor resources, two rooms and doctor rosters |
| Beds | 10 beds: initially 5 available, 4 occupied and 1 under maintenance; 6 admissions including a discharged stay and an admission awaiting allocation |
| Emergency | 4 visits: Arrived, Triaged, In treatment and Discharged, with linked encounters/assessments |
| Attendance | 6 saved examples across today/yesterday, including Present, Late, Absent and Half day; neither presenter has an attendance record |

All records are fictional. They are inserted as fixtures without sending messages, creating payment requests or enqueuing notification/billing jobs. Historical records are prepared examples, not activity claimed to have been performed by hospital staff.

## Actions intentionally left for the presentation

1. **Staff:** activate Checkpoint Pharmacist Asha Nair, edit a staff phone number, or create a new fictional staff account. Avoid deactivating the signed-in presenter.
2. **Patients:** open Asha Patel [Demo] to show an allergy, Rohan Mehta [Demo] for a chronic condition, then register a new fictional patient or edit an existing demo profile.
3. **Appointments:** today's appointment reasons identify live reschedule, status-change, OPD check-in and cancellation examples. Yesterday contains Completed/No-show examples. Tomorrow has free slots; for example Dr Aditi Rao and Consultation Room 1 are initially free at 11:00 IST. Booking remains subject to backend rules and any changes you make.
4. **Beds:** Asha Patel [Demo] is ready for transfer; Rohan Mehta [Demo] is ready for discharge; Nisha Shah [Demo] is admitted without a bed and ready for allocation. Meera Iyer [Demo] has General Ward → ICU history. Available beds include General 102 A/B, Private 201 A/B and ICU 301 B.
5. **Emergency:** Leela Kapoor [Demo] awaits initial triage; Neel Verma [Demo] is triaged and ready to start treatment; Tara Menon [Demo] is in treatment and ready for an outcome; Anil Joshi [Demo] is a closed example. Recording Admitted still requires a separate inpatient admission/bed allocation.
6. **Attendance:** clock in as the presenter during the meeting, then clock out when explaining saved attendance. The backup account is also left unused. Do not consume these actions during rehearsal. One clock-in/out is allowed per account per UTC attendance day.

Appointments are displayed in IST. Attendance record dates use UTC. Today's attendance list initially shows three records; expand the date filter to include yesterday to show all six. Seeded patients can be in different departments; they are clearly marked [Demo]. No fake ABHA identifiers are inserted.

## Repeatable commands

From the repository root:

```powershell
npm --prefix backend run demo:seed
npm --prefix backend run demo:check
```

The date defaults to today in Asia/Kolkata. For a different presentation date:

```powershell
$env:DEMO_SEED_DATE = '2026-12-20'
npm --prefix backend run demo:seed
Remove-Item Env:DEMO_SEED_DATE
```

Each date has its own branch, accounts, patient identifiers and fixture IDs. Emails use `checkpoint.YYYYMMDD.presenter@example.test` and `checkpoint.YYYYMMDD.backup@example.test`.

New accounts use `DEMO_SEED_PASSWORD` if set, otherwise `SEED_ADMIN_PASSWORD`; at least 12 characters are required. Use local environment configuration rather than placing passwords in commands or committed files. Changing those variables does **not** reset passwords of accounts that already exist.

`demo:check` reads current counts and whether presenter clock-in is still available. It does not write fixture data. A local report without passwords is saved under ignored `backend/var/demo/checkpoint-YYYY-MM-DD.json` after seeding.

## Preservation guarantees and limitations

- The CLI refuses production mode, remote hosts, ports other than 5433 and database names other than `medios`.
- It requires the existing DEMO hospital, roles and plan features. It never changes existing hospital, role, permission or plan configuration.
- IDs are stable for the same hospital/date/version. Inserts use `findUnique` followed by `create`; there are no record updates/deletes and no reset command.
- The entire fixture runs in one transaction. Natural-key collisions fail and roll back instead of updating the conflicting row.
- Before and after insertion, every pre-existing row in the affected models is compared, including existing passwords, statuses and timestamps. Values are not printed or written to a backup file. If they changed during the seed, the seed rolls back.
- Initial run verified **464** pre-existing affected rows unchanged. The immediate second run created **zero** rows and verified **563** existing rows unchanged.
- Rerunning the same date deliberately preserves live edits, cancelled appointments, transferred/discharged beds and attendance already recorded. It does not restore an earlier demo state. Use a new date for a fresh presentation dataset.
- The seed adds only local data. No production/deployed database is seeded, and a frontend deployed on Vercel does not receive this dataset automatically.

## Verification

```powershell
npm --prefix backend run test:demo
```

Database preservation/idempotency verification uses the isolated test database and an intentionally rolled-back transaction:

```powershell
cd backend
node --env-file=var/local-postgres/test.env --test scripts/demo/checkpoint-seed.integration.test.mjs
```

That integration test requires `REQUIRE_TEST_DATABASE=true` and refuses any database other than local `medios_test`. Unit and PostgreSQL tests passed before the local seed was run. Read-only API checks then confirmed presenter login/branch scoping, all six feature datasets and unused presenter attendance.
