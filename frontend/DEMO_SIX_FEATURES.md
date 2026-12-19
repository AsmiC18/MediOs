# Six-feature review

These are connected hospital workflows, using staff authentication and the NestJS API. Other visible hospital screens can still contain demo data. This document does not certify production readiness.

The [OPD check-in and patient queue](OPD.md) is now connected as the next workflow after appointment scheduling.

A curated fictional dataset is available in the dated Checkpoint Demo branch. See [demo login, seeded records and reserved live actions](../backend/DEMO_DATA.md). Use the presenter account to keep the walkthrough scoped to that branch.

| Feature | Route | Demonstrable behavior |
| --- | --- | --- |
| Staff management | `/staff/settings/staff` | Search and create accounts, edit details, assign roles/branches, deactivate access. |
| Patient management | `/staff/patients` | Register, search, open profiles, edit demographics and medical information. |
| Appointment scheduling | `/staff/scheduling` | Book, reschedule, cancel, complete or mark no-show; check resource availability. |
| Bed management | `/staff/departments/ipd` | Add/edit beds, maintenance/available status, create admissions with or without a bed, allocate, transfer, discharge/cancel, inspect bed history. |
| Emergency | `/staff/departments/emergency` | Register a visit for an existing patient, record assessments, escalate triage, start treatment, record outcome, inspect assessment history. |
| Staff attendance | `/staff/attendance` | Clock in/out for the signed-in account, review saved staff records by date, branch, name and status. |

## Five-minute walkthrough

1. Staff (40 seconds): show accounts and Add staff member. Explain hospital-provided accounts and role/branch access.
2. Patients (50 seconds): search and open a patient, show registration and editing. A patient record does not automatically create a portal login.
3. Appointments (50 seconds): open an appointment and show calendar views, booking and rescheduling. Conflicting bookings are rejected.
4. Beds (60 seconds): show available versus occupied beds, open an admission's history, demonstrate transfer or discharge using a fictional patient.
5. Emergency (60 seconds): register/select a fictional visit, save triage and start treatment; show assessments and outcomes.
6. Attendance (40 seconds): show real records and personal clock-in/out. There is one record per account per UTC attendance day.

Use fictional records only. Changes persist in the selected database. Do not repeatedly clock in/out expecting the same-day attendance record to reset.

## Backend connections

- Beds: `GET/POST /ipd/beds`, `PATCH /ipd/beds/:id`.
- Admissions: `GET/POST /ipd/admissions`, `GET /ipd/admissions/:id`, `POST /ipd/admissions/:id/bed`, `/transfer`, `/discharge`, `/cancel`.
- Emergency: `GET/POST /emergency/visits`, `GET /emergency/visits/:id`, `GET/POST /emergency/visits/:id/triage`, `POST /emergency/visits/:id/start-treatment`, `/disposition`, `/cancel`, `/escalate`.
- Attendance: `GET /attendance`, `POST /attendance/clock-in`, `POST /attendance/clock-out`.
- Each route requires the relevant read permission; changes require its manage permission. New admissions and visits also require patient search permission in the UI. Backend guards remain authoritative.
- Beds and admissions require a branch. Hospital-wide emergency visits are supported. Branch-assigned accounts remain scoped by the backend.
- Bed changes share allocation's transaction lock; allocation, transfer, discharge and cancellation serialize per admission to prevent inconsistent occupancy.
- Attendance list identity includes only staff/branch id and name, without requiring access to the full user directory.

## Setup and deployment

- Run PostgreSQL, migrate the schema, run the API and configure `VITE_API_BASE_URL` for the frontend. No new migration is required by these integrations.
- Feature gates apply in addition to role permissions: IPD requires `IPD`, emergency requires `EMERGENCY`, and attendance requires `ATTENDANCE`.
- The existing Growth plan includes these modules. The local DEMO hospital was assigned that existing plan through the authorized plan API. Production plan assignments were not changed.
- Where permitted, inspect `GET /plans`, then use `PUT /hospitals/:hospitalId/plan` with `{ "planId": "<existing-plan-id>" }`. Do not disable feature guards to make a demo work.
- Vercel serves the frontend only. The hosted website still needs a reachable HTTPS backend/database, `VITE_API_BASE_URL` set before rebuilding, and backend CORS origins matching the frontend domains. Existing local demo accounts do not automatically exist in a production database.

## Current boundaries

- Bed management handles current admissions and occupancy, not future dated bed reservations. Backend bed statuses are Available, Occupied, Maintenance and Inactive; fake Cleaning/Reserved states were removed from the screen.
- Emergency uses Arrived → Triaged → In treatment → outcome. Priority values are Emergency/Urgent/Normal. Escalation flags an assessment; it does not silently change its priority. External alerts are not verified.
- An emergency outcome of Admitted does not create an inpatient admission or allocate a bed. Use Bed management separately.
- Emergency intake requires a registered patient. Anonymous/unidentified-patient intake and provider assignment are not implemented by these screens.
- Attendance dates follow the current backend UTC-day policy, while timestamps display in IST. Overnight clock-out into a different UTC attendance day is not supported. The UI does not fabricate absence records, monthly figures, payroll results or correction actions.
- Attendance late/early-leave calculations use configured work schedules; manual corrections and biometric/device integrations remain outside this implementation.
- No claim is made that the complete billing, pharmacy, diagnostics, insurance or other hospital modules are integrated.

## Verification

- Frontend tests cover existing auth/staff/patient/scheduling/workforce flows plus operation payloads, blank-vital handling, bed choices and API contracts.
- Focused backend tests use the isolated `medios_test` database and cover permissions/scope, persistence and bed/admission concurrency. Do not point integration tests at the demo database.
- Real local HTTP verification exercised allocation, transfer, discharge, history, maintenance, emergency triage/treatment/discharge and attendance duplicate rejection. The temporary attendance account was deactivated afterward.
- Browser verification exercised admission with a selected patient/bed, transfer, reload persistence, bed history, emergency registration and triage, and the attendance list/clock-in confirmation. Personal clock actions were verified through the real API using a separate test account so Demo Admin remains available for a live clock-in demonstration.

See also `AUTHENTICATION.md`, `STAFF_MANAGEMENT.md`, `PATIENTS.md`, `SCHEDULING.md` and `WORKFORCE.md`.
