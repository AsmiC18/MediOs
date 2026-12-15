# Patient registration and records

The patient CRM routes now use the NestJS API and PostgreSQL:

| Route | Permission | API |
| --- | --- | --- |
| `/staff/patients` | `patients:read` | `GET /patients` with search, risk filter and pagination |
| `/staff/patients/new` | `patients:create` | `POST /patients` |
| `/staff/patients/:patientId` | `patients:read` | `GET /patients/:id` |
| Profile editing | `patients:update` | `PATCH /patients/:id` |
| Profile timeline | `patients:read` | `GET /patients/:id/timeline` |
| Medical field history | `patients:read` | `GET /patients/:id/field-history` |

See [AUTHENTICATION.md](AUTHENTICATION.md) for API/session setup. The API derives
hospital and branch scope from the authenticated user. Branch-scoped registration
uses the staff member's assigned branch; hospital-wide users can choose an active
branch when they have `branches:read`. Branch catalogues use `GET /branches`.

## Record handling

- Registration requires first name and an Indian mobile number. The backend
  normalizes the phone to `+91` format and rejects duplicate hospital/phone pairs.
- Last name, email, date of birth, gender, allergies, chronic conditions,
  emergency contacts and a manually recorded ABHA number are supported.
- Date of birth is optional. Age is calculated only when a birth date is known;
  the form never guesses a birth date from age.
- Allergy and chronic-condition inputs use comma-separated values. All existing
  emergency contacts are preserved when editing unrelated fields.
- Editing patches changed fields only. Email, date of birth and gender can be
  explicitly cleared using `null`; medical arrays can be cleared using `[]`.
- Saving an ABHA number does not verify it or establish ABDM linkage.
- Merged/anonymized records do not offer editing. A merged record links to the
  retained patient record.

The list searches full name, phone, email and patient ID on the server. It keeps
clinical arrays out of list responses, following the existing backend projection.
An unevaluated follow-up risk is displayed as **Not evaluated**, rather than
claiming a normal clinical status.

The timeline shows actual appointment, prescription, invoice, diagnostic and
insurance-claim events from the backend. An issued invoice is not displayed as
a payment. Medical field history covers allergies, chronic conditions and
emergency contacts; it is not a complete demographic audit log. Each section has
independent loading, error, retry and empty states.

## Existing limits

The database currently has no patient address field, so the connected form does
not present an address input that cannot be saved. Patient merge, ABDM verification,
risk evaluation controls and communication preferences are not connected in this
frontend slice. [Appointment scheduling](SCHEDULING.md) is now connected separately;
the other hospital module screens still require their own API integrations.

Old `medios_patients` browser data is not read, uploaded or deleted automatically.
The connected patient screens do not create mock records or store patient details
in localStorage. Real records use backend UUIDs, replacing demo IDs such as P001.
Some unrelated demo screens may still display their own static patient examples.

## Verification

Run `npm test` and `npm run build` in `frontend`. Backend regressions cover search
scope, nullable demographics, branch restrictions, data minimization and the
existing patient CRM integration suite. Database-required Jest runs must use the
isolated `medios_test` database, not the development database `medios`.

Local end-to-end checks include registration, duplicate-phone rejection, full-name/
phone/ID search, optional-field clearing, medical edits and persisted reload,
real field-history entries and an empty timeline for a new patient. Test records
use fictional names; no real patient data is required.
