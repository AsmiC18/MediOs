# Connected appointment scheduling

Open `/staff/scheduling` from the staff sidebar. The calendar and appointment
actions use the NestJS API and PostgreSQL, with no static appointments, doctors,
rooms or simulated successful bookings. See [AUTHENTICATION.md](AUTHENTICATION.md)
for backend connection setup.

## Supported actions

| Action | Endpoint |
| --- | --- |
| Read calendar window/status/branch | `GET /appointments?startAt=...&endAt=...&status=...&branchId=...` |
| Load current appointment details | `GET /appointments/:id` |
| Search registered patients | `GET /patients?search=...&page=1&limit=20` |
| Read resource choices | `GET /resources` |
| Add doctor/room/equipment/theatre resource | `POST /resources` |
| Read branch choices | `GET /branches` |
| Book | `POST /appointments` |
| Reschedule, change resources, reason or notes | `PATCH /appointments/:id` |
| Mark completed or no-show | `PATCH /appointments/:id` with `status` |
| Cancel while retaining the record | `DELETE /appointments/:id` |

The route requires `scheduling:read`. Writes require `scheduling:manage`; new
booking also needs `patients:read` for patient search. Branch choices require
`branches:read`. Backend permissions, branch scope and the hospital's scheduling
plan entitlement remain authoritative. Errors such as disabled plan features or
denied access are shown rather than replaced with demo data.

## Calendar and booking behavior

- All displayed/entered times use **Asia/Kolkata (IST, UTC+05:30)**, independent of
  the browser timezone. Requests send UTC ISO timestamps. This is currently a
  fixed display timezone, not a hospital-selectable timezone preference.
- Day view is an agenda; week/month views group actual events by date. Weeks
  begin Monday. Month view includes a six-week grid with adjacent-month dates.
- Calendar queries include any appointment overlapping the requested interval;
  the end boundary is exclusive. Invalid/reversed bounds return an API error.
  This replaces the previous wholly-contained-range filtering behavior.
- Simultaneous appointments remain separate records. Resource filtering operates
  on the real appointments loaded for the selected calendar window.
- Patient selection uses real search results, capped at 20 per search. Refine the
  query when there are more matches. There are no typed/invented patient IDs.
- Choose at least one active resource. Branch appointments offer compatible
  branch/global resources from the API's permitted scope. Hospital-wide bookings
  offer hospital-wide resources. The backend validates resource reservations.
- The server enforces resource conflicts and applicable work schedules, booking
  duration/advance/cancellation rules, rosters and provider leave. No available
  slot is promised before the backend accepts a booking.
- Rescheduling sends only changed fields. An unrelated notes edit does not
  resend times or resources. The patient and branch cannot be changed through
  the edit form.
- Completion, no-show and cancellation require confirmation. Terminal records
  do not offer rescheduling or further status transitions. Failed writes retain
  the form and display the backend error; network-failed writes are not retried.

## Remaining scope

Resource creation reserves a named doctor/room/etc.; it does not create or link
a staff login. The existing resource API does not expose staff-user linking.
Provider-specific roster/leave checks depend on `Resource.userId` already being
configured. An unlinked doctor resource still has resource-conflict and applicable
branch schedule/booking-rule checks, but cannot enforce a staff member's leave.

Roster editing, leave requests/approval, staff-resource linking, booking-rule and
work-schedule settings, resource editing/deactivation, availability suggestions,
drag-and-drop rescheduling and patient-portal booking are separate integrations.
No fake department filter is shown because resources/appointments do not expose
a scheduling department relationship through these APIs.

Notification/outbox creation is existing backend behavior; this frontend slice
does not establish email or other message delivery. Local scheduler/worker and
external integrations remain configured separately. WhatsApp is outside scope.

## Verification

Run `npm test` and `npm run build` in `frontend`. Scheduling tests cover timezone
conversion, calendar bounds, month navigation, simultaneous/overnight events,
safe patch payloads, branch resources and API error handling. Backend regression
checks run against isolated `medios_test`, covering calendar overlap, branch
scope, booking rules, rosters/leave and terminal statuses.

Local API/browser smoke checks cover resource creation, patient search, booking,
conflict rejection, concurrent-time records, rescheduling, cancellation retention,
completion/no-show and events spanning midnight. Only fictional local test records
are needed. No database migrations or deployment credentials were added.
