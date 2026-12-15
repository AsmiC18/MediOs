# Staff rosters, leave and doctor links

These staff-sidebar pages use real API/database records:

| Route | View permission | Write permission |
| --- | --- | --- |
| `/staff/scheduling/roster` | `roster:read` | `roster:manage` |
| `/staff/scheduling/leave` | `leave:read` | `leave:manage` |
| `/staff/scheduling/providers` | `scheduling:read` | `scheduling:manage` and `users:read` |

Creating a roster/leave record also requires `users:read` in the frontend to
search staff accounts. Existing records include only staff ID/name display data,
so viewing them does not require access to the full staff directory. Branch
choices require `branches:read`. Backend scheduling plan entitlement still applies.

## Doctor-to-staff linking

The new `PATCH /resources/:id/staff` accepts `{ "userId": "<staff UUID>" }` or
explicit `{ "userId": null }` to unlink. Missing/invalid IDs are rejected.
Only doctor resources can be linked. New links require active resources and staff,
matching hospital, permitted branch access and compatible branch assignments.
A hospital-wide resource cannot link branch-assigned staff. The existing database
uniqueness constraint permits one doctor resource per staff account per hospital;
duplicates return a conflict. Link changes are audited. Changing a linked
resource's branch also revalidates its staff compatibility.

Linking configures availability checks; it does not create a staff account or
grant login permissions. Resource creation and staff provisioning remain separate.
Unlinking has an explicit confirmation because it removes provider-specific
roster/leave checks for subsequent bookings. Existing appointments are not changed.

## Roster workflow

- `GET/POST /roster-entries` lists/creates shifts; `PATCH /roster-entries/:id`
  edits date, start/end time and notes. `DELETE /roster-entries/:id` removes a shift
  after a permanent-removal confirmation. Removing it restores fallback schedule
  behavior rather than marking the doctor unavailable.
- There is one shift per staff member per date. Duplicate dates and reversed/
  overnight shifts are rejected. Staff selection uses real, active, compatible
  accounts; searches show the first 20 matches and can be refined.
- `GET /roster-entries/calendar-context?branchId=...` returns the effective
  schedule timezone and working hours under the caller's hospital/branch scope.
- Shift times are **wall-clock times in that effective timezone**, not automatically
  IST. The existing scheduling backend falls back to **UTC** if no work schedule
  is configured. The roster page displays the actual value. Configure a hospital
  or branch work schedule before expecting local clinic hours; a work-schedule
  settings screen is still separate work.
- Hospital-wide users select one branch context at a time. The default view shows
  hospital-wide records; it is not an all-branch aggregate. Branch-scoped users
  remain in their assigned branch. Date filtering is server-backed.

## Leave workflow

- `GET/POST /leaves`, `PATCH /leaves/:id`, and `POST /leaves/:id/cancel` provide
  listing, active-leave creation/editing and cancellation with retained history.
- The current schema has **ACTIVE/CANCELLED**, with no request/approval stage.
  The frontend says this explicitly and does not simulate approval/rejection.
- Leave inputs/display use **IST (UTC+05:30)**; requests send UTC timestamps.
  Date-range queries include leave overlapping the window, even if it began
  before the window. Query end bounds are exclusive.
- Overlapping active leave is rejected by the backend. Cancelled leave cannot
  be edited and no longer blocks new bookings. Editing a reason does not alter
  the original time precision or staff/branch assignment.

Linked resources use the existing scheduling policy to enforce roster hours and
active leave when booking/rescheduling. Existing appointments require separate
review after availability changes; these screens do not automatically cancel or
move them. Staff login status and resource activation are separate settings.

## Validation and scope

Frontend regression tests cover scoped routes, staff choices, time conversion,
safe edit payloads, date ranges and link/cancel/remove API contracts. Backend tests
use isolated `medios_test` for scope, uniqueness, roster, leave and booking policy.
Local API smoke checks prove that a linked roster blocks out-of-shift booking,
active leave blocks overlapping booking, and cancellation restores availability.
Browser checks cover saved roster edits, leave creation/edit/cancellation and
link/unlink persistence. Temporary local test accounts/resources are deactivated
after testing; no real staff or patient data is needed.

Bulk roster generation, approval-based leave, recurring/overnight shifts,
work-schedule/booking-rule settings, conflict review for existing appointments,
attendance/payroll integration and self-service leave requests remain outside
this slice. No schema migrations or new external services were required.
