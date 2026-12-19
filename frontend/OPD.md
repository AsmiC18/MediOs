# Connected OPD queue

Route: `/staff/departments/opd`. The screen uses persisted appointments and queue entries; the former in-memory sample patients and drag ordering are no longer used.

## Workflow

1. Register a patient and book their appointment in Scheduling.
2. In appointment details, choose **Check in for OPD**. This opens OPD on the appointment's queue date with that appointment selected. Alternatively select a queue date and use **Check in appointment** from OPD.
3. Confirm check-in to create a numbered waiting token.
4. Optionally change priority to Urgent; urgent entries appear before Normal entries, ordered by token within each priority.
5. **Call patient → Start consultation → Complete consultation**. These are on-screen queue states, not phone calls or external messages.
6. Completion marks the scheduled appointment Completed; No-show marks it No-show. Both retain the queue history and recorded timestamps.
7. Cancel queue entry closes only the token and preserves the appointment. If still scheduled, that appointment can check in again with a new token.

The board refreshes every 20 seconds when visible, pauses automatic refresh while a dialog is open, refreshes on returning to the tab, and also provides manual refresh. It uses polling, not WebSockets. Search supports token, patient name/phone and resource names, with branch, status, priority and active/closed filters. Changes select the relevant active or closed view so the saved record remains visible.

## Access and backend

- `opd:read` opens the queue and visit details; `opd:manage` permits queue actions.
- Selecting appointments for check-in also requires `scheduling:read` in the UI. Managing existing queue visits does not require appointment directory access.
- The hospital plan must enable `OPD`. Backend JWT, permission, feature and branch checks remain authoritative.
- `GET /opd/queue` accepts date/branch/status/priority filters; `GET /opd/queue/:id` loads visit details.
- `POST /opd/queue/check-in` accepts `{ "appointmentId": "..." }`.
- `POST /opd/queue/:id/call`, `/start`, `/complete`, `/no-show`, `/cancel` implement transitions.
- `PATCH /opd/queue/:id/priority` accepts Normal/Urgent enum values `NORMAL` or `URGENT`.
- Check-in locks and rereads the appointment in its transaction, preventing two simultaneous check-ins from creating duplicate active tokens. Token numbers are allocated per hospital and queue date, not separately per doctor or branch.
- Status and priority writes reject stale snapshots instead of silently overwriting another user's queue action. Consultation completion/no-show synchronize the appointment within the same transaction.
- Calling/starting/completing a token is rejected if the linked appointment was closed or moved to another UTC date. Cancel that stale token first. Stale in-consultation tokens can also be cancelled without rewriting the appointment's current status.
- No schema migration or dependency installation is required.

## Dates and boundaries

- Queue date is the appointment start's **UTC calendar date**, matching the existing backend. Timestamps display in IST. An appointment at 01:00 IST belongs to the previous UTC queue date; the Scheduling shortcut chooses that date automatically.
- Check-in is appointment-based. Direct walk-in queue registration, manual drag ordering, external announcement systems, clinical notes, prescriptions and automatic billing are not implemented by this screen.
- Check-in currently permits an eligible appointment on its selected date without enforcing an arrival-time window. It does not enforce that the selected date is today.
- This is a staff queue board containing patient information, not a public waiting-room display.
- A closed visit cannot be reopened or reprioritized. A cancelled token is retained even after a replacement token is created.
- Cancel a token before moving its appointment to another date. The queue does not silently migrate an existing token to a different date.
- Hosting configuration remains separate: a deployed frontend still needs a reachable HTTPS backend/database, Vite API configuration and backend CORS.

## Verification and short demo

- Frontend tests cover UTC day boundaries, eligibility, urgent ordering, lifecycle actions, stale-appointment cleanup and API contracts.
- PostgreSQL tests cover full lifecycle, appointment synchronization, branch/hospital isolation, simultaneous check-ins, duplicate calls and closed/rescheduled appointments.
- Real local HTTP checks covered urgent priority, duplicate protection, completion, cancellation/re-check-in and no-show.
- Browser walkthrough covered the Scheduling shortcut, selected-appointment check-in, token creation, calling, starting and completing consultation, and seeing Completed in Scheduling afterward.

Explain it as: **“A booked patient checks in and receives a queue token. Reception can prioritize and call them, then track consultation progress. Completing the visit updates the appointment and keeps the visit history.”**
