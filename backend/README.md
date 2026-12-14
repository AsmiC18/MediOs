# MediOS backend

NestJS REST API for hospital operations with Prisma, PostgreSQL, JWT authentication, RBAC, and domain modules across patients, scheduling, billing, clinical, pharmacy, insurance, ABDM, and more.

## Requirements

- Node.js 22+
- Docker Desktop (for PostgreSQL)

## Quick start

```bash
cd backend
npm install
cp .env.example .env
# Set POSTGRES_PASSWORD and the matching DATABASE_URL before starting PostgreSQL.
docker compose up -d postgres
# Set a non-empty demo admin password (required for seed; do not commit real values):
# SEED_ADMIN_PASSWORD=your-local-dev-password
npx prisma generate
npx prisma migrate deploy
npm run permissions:sync
npm run prisma:seed
npm run start:dev
```

Demo staff login after seed: email `admin@test.com`, hospital code `DEMO`, and the password you configured in `SEED_ADMIN_PASSWORD`.

### Local preview with a configured database

After configuring `.env`, applying migrations and running the development seed:

```bash
npm run build
npm run start:local
```

`start:local` loads `.env` before importing application modules. This is necessary
because JWT configuration is evaluated during module imports. The command uses
the compiled application; run `npm run build` again after backend source changes.
Keep `.env` private: it contains the database password, signing and encryption
keys, and your local seed password. It is excluded from Git.

For a native PostgreSQL installation, use the same host port (`5433`) and matching
credentials in `DATABASE_URL`. A portable Windows installation can live under
the ignored `var/local-postgres` directory. Start its existing database with:

```powershell
# Run from backend; assumes the portable binaries and database were initialized.
& .\var\local-postgres\pgsql\bin\pg_ctl.exe start -D .\var\local-postgres\data -l .\var\local-postgres\postgres.log
# Stop the local database when finished (stored data is retained):
& .\var\local-postgres\pgsql\bin\pg_ctl.exe stop -D .\var\local-postgres\data -m fast
```

Allow the frontend's actual origin in `CORS_ORIGINS` (including its port). Open
`http://localhost:3000/health` to confirm `database: "up"`. External payments use
`RAZORPAY_MOCK_MODE=true` for local testing; keep ABDM and background scheduling
disabled until those integrations are being tested explicitly.

PostgreSQL is published on host port **5433** so it does not collide with a local Postgres install on 5432.

Then open:

- http://localhost:3000
- http://localhost:3000/health

`/health` reports `database: "up"` once Postgres is ready.

## Docker (full stack)

One image runs both the API and the background worker (different commands). The scheduler runs **inside the API process only**.

1. Set Postgres password for Compose substitution (project-root `.env`, not committed):

   ```bash
   echo POSTGRES_PASSWORD=your-local-postgres-password >> .env
   ```

2. Copy Docker application env (API + worker):

   ```bash
   cp .env.docker.example .env.docker
   # Edit .env.docker — JWT_SECRET (32+ chars), CORS_ORIGINS, and Razorpay keys.
   # ABDM stays disabled (ABDM_ENABLED=false). NHA credentials and
   # ABDM_CALLBACK_SECRET are required only after ABDM_ENABLED=true.
   ```

3. Build and start Postgres, API, and worker:

   ```bash
   docker compose build
   docker compose up -d
   ```

4. Apply migrations **once** (from host or a one-off container):

   ```bash
   npx prisma migrate deploy
   npm run permissions:sync
   ```

5. Verify `GET http://localhost:3000/health` → `database: "up"`.

## Production operations

### Architecture

```text
PostgreSQL
    ├── API container     → HTTP + job scheduler (leader lock in Postgres)
    └── Worker container  → claims and runs background jobs
```

Same Docker image; API runs `node dist/src/main.js`, worker runs `node dist/src/worker.js`.

### Startup order

1. PostgreSQL (healthy via `pg_isready`)
2. Database migrations (`npx prisma migrate deploy`) — not run automatically on API boot
3. API container
4. Worker container (depends on Postgres only, not on API)

### Build and start

```bash
docker compose build
docker compose up -d
```

### Verify API

```bash
curl -s http://localhost:3000/health
```

Expect JSON with `"database": "up"` when Postgres is reachable.

Docker also marks the API healthy when `GET /health` succeeds.

### Verify scheduler (API logs)

Look for structured log events:

- `scheduler_started`
- `scheduler_tick` with `"leaderAcquired": true` (one leader when multiple API replicas share Postgres)

Non-leaders log `"leaderAcquired": false`, `"outcome": "skipped"`.

### Verify worker (worker logs)

- `worker_started` on boot
- `job_executed` with `"outcome": "completed"` or `"failed"` as jobs run

The worker does **not** expose HTTP. Liveness is the running process plus these logs.

**Note:** Both the API and the worker call `validateProductionConfig()` at startup (including required `FIELD_ENCRYPTION_KEY` in production). Use the same `.env.docker` for both containers so validation, encryption, Razorpay, Postgres, and notification email settings stay aligned.

### Stuck jobs

Jobs stuck in `RUNNING` with an old `lockedAt` (older than `JOB_WORKER_STALE_LEASE_MS`, default 5 minutes) are reset to `PENDING` by the worker stale-lease recovery. Inspect the `Job` table in PostgreSQL.

### DEAD jobs

Rows with `status = DEAD` include `lastError`. There is no admin replay API; investigate and re-enqueue manually only with idempotency in mind.

### Restart

```bash
docker compose restart api worker
```

Prefer `docker compose down` / `up -d` for image updates. Send SIGTERM (Compose default) so the worker can drain in-flight jobs.

### Migrations

```bash
npx prisma migrate deploy
```

Run after Postgres is up and before or after API/worker start; do not rely on automatic migration on every API container start.

### Global permission catalogue (production)

RBAC permission **names** are defined in code (`src/roles/permission-catalogue.ts`). Migrations do not insert them. After every deploy that changes the catalogue, sync permissions **without** running the full demo seed:

```bash
npm run permissions:sync
npm run permissions:verify
```

- **`permissions:sync`** — idempotent upsert of every canonical permission by unique `name` (updates descriptions only; does not create hospitals, users, or role grants).
- **`permissions:verify`** — exits non-zero unless the database contains all expected permissions with matching descriptions (currently the same count as `GLOBAL_PERMISSION_CATALOGUE` in code).

Use `npm run prisma:seed` only when you intend to create or refresh **demo** hospital data and grant the demo ADMIN role all catalogue permissions. Production role assignments remain your operational responsibility after sync.

### Data residency, backups, and privacy retention (J4)

MediOS does **not** enforce cloud region or backup policy in application code. Production operators must define **deployment and infrastructure** controls, including:

- Application and worker compute in an **India-region** footprint appropriate to your DPDP and contractual obligations
- **PostgreSQL** hosted in India with **encryption at rest** on primary storage
- **Encrypted backups**, documented **backup retention**, periodic **restore testing**, and a written **disaster recovery** plan
- Explicit **cross-region replication** policy (allowed destinations, encryption in transit, key custody)
- Vendor **data residency** requirements for WhatsApp, Razorpay, ABDM gateway, and any observability tools

Optional **privacy retention** purges (disabled by default) remove aged **audit logs**, terminal **WhatsApp messages**, and terminal **notifications** only. They do **not** delete patients, clinical records, invoices, payments, or ABDM consent. Enable only with explicit env configuration:

- `PRIVACY_RETENTION_ENABLED=true`
- `JOB_PRIVACY_RETENTION_SCHEDULER_ENABLED=true`
- `JOB_PATIENT_AT_RISK_SCHEDULER_ENABLED=true` (patient CRM at-risk; one `patient.at_risk.evaluate` job per hospital per UTC day)
- `JOB_ATTENDANCE_MONTHLY_SUMMARY_SCHEDULER_ENABLED=true` (payroll-ready attendance aggregation; one `attendance.monthly.summary` job per hospital per completed UTC month)

**Staff attendance → consultation billing (A2):** configure a hospital-level consultation fee before automatic draft invoices are created from doctor clock-in events (`PATCH /billing/config/consultation-fee`, requires `billing:manage`). Fields are stored on `Hospital`: `consultationFeeUnitPrice`, optional `consultationFeeHsnSac`, and `consultationFeeGstRate` (defaults to `0`). If the fee is missing or zero, the billing worker fails permanently (no zero-value line). Link staff users to doctor resources via `PATCH /scheduling/resources/:id` with `userId` (DOCTOR resources only). Consultation events use `staff.attendance.consultation` (not WhatsApp); dedupe key on invoice lines is `staff.attendance.consultation:{appointmentId}`.

- `PRIVACY_RETENTION_AUDIT_LOG_DAYS`, `PRIVACY_RETENTION_WHATSAPP_MESSAGE_DAYS`, `PRIVACY_RETENTION_NOTIFICATION_DAYS` (positive integers; validated in production)
- `PRIVACY_RETENTION_BATCH_SIZE` (bounded delete batch per job run)

### Notification email durability

Patient/staff notification **email** and **in-app** delivery run inside the durable `notification.dispatch` job (outbox → job → channel adapter). Outbox rows with `channel: 'whatsapp'` use the same job but are **not** sent to Meta—they are marked **SKIPPED** when policy allows delivery (`channel_not_configured`). That job provides retries, idempotency keys, and terminal `FAILED` or `SKIPPED` notification rows. There is no second email-only queue in this repository.

**Internal vs external:** this repository implements **internal retention enforcement** (configurable cutoffs, durable `privacy.retention.purge` jobs, tenant isolation, audit). Which retention periods satisfy DPDP, clinical norms, or finance law for your organisation is an **external legal/operational policy** decision—the env day counts above are operator-configured, not legal advice.

### Rate limiting (J3)

Login, refresh, registration, and webhook ingress rate limits use **PostgreSQL-backed counters** (`RateLimitBucket` table) so multiple API replicas share the same limits. Apply migrations that include `RateLimitBucket` before relying on limits in production.

- **Login:** failed attempts per client IP + normalized email (`LOGIN_RATE_LIMIT_*`).
- **Refresh:** all refresh attempts per IP + SHA-256 hash prefix (`REFRESH_RATE_LIMIT_*`). Plaintext refresh tokens are never stored in rate-limit keys.
- **Registration:** attempts per IP + target `hospitalId` (`REGISTRATION_RATE_LIMIT_*`).
- **Webhooks:** ingress per provider + IP (`WEBHOOK_RATE_LIMIT_*`) on Razorpay and ABDM callback routes. Signature/secret verification still runs after the limit check. WhatsApp webhooks are not registered on the staff API (Phase B).

HTTP **429** responses from rate limiting include a **`Retry-After`** header (seconds until the bucket resets).

**Trusted proxy:** set `TRUST_PROXY=true` only when the API sits behind a reverse proxy that strips untrusted `X-Forwarded-For` and sets the client IP correctly. With `TRUST_PROXY=false` (default), only the direct connection IP is used so clients cannot spoof forwarded headers.

**Edge/WAF:** application rate limits do not replace API-gateway or WAF volumetric protection for general authenticated API traffic or large-scale DDoS.

Staff **HTTP** routes for manual WhatsApp send/list and `/webhooks/whatsapp` are removed (Phase B). Legacy in-process WhatsApp send services were removed in Phase D1; notification outbox rows may still use `channel: 'whatsapp'` and are skipped at dispatch when policy allows delivery (`channel_not_configured`). Database tables for historical WhatsApp messages remain until a later migration phase.

### Seed

`npm run prisma:seed` creates demo data, runs the same permission sync as `permissions:sync`, and grants the demo ADMIN role every catalogue permission. **`SEED_ADMIN_PASSWORD` must be set to a non-empty value** in `.env` (see `.env.example`); the seed fails if it is missing or blank. **Do not run seed blindly in production** unless you intend to create or update demo admin credentials. For production permission rows only, use `permissions:sync` (see [Global permission catalogue](#global-permission-catalogue-production)).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run start:dev` | Run the API with watch mode |
| `npm run start:prod` | Run the compiled API (`dist/src/main.js`) |
| `npm run start:worker` | Run the background job worker (`dist/src/worker.js`) |
| `npx prisma generate` | Generate the Prisma client |
| `npx prisma migrate dev` | Create/apply migrations (when models exist) |
| `npm run permissions:sync` | Upsert global RBAC permission catalogue (no demo data) |
| `npm run permissions:verify` | Fail if DB permissions do not match the canonical catalogue |

### API documentation (OpenAPI)

When the API is running locally:

- Swagger UI: [http://localhost:3000/api/docs](http://localhost:3000/api/docs)
- OpenAPI JSON: [http://localhost:3000/api/docs-json](http://localhost:3000/api/docs-json)

Staff protected routes document the `staff-jwt` bearer scheme (session-bound access token from `POST /auth/login`).

## Layout

```
src/
  auth/
  users/
  patients/
  scheduling/
  billing/
  abdm/
  audit/
  common/
  main.ts
```

## ABDM (Week 5)

The `src/abdm/` module provides a local ABDM foundation with tenant isolation, RBAC, audit logging, and mock-first external adapters.

### Staged runtime

`ABDM_ENABLED` defaults to **false**. Real NHA gateway calls stay off until sandbox credentials exist and an operator sets `ABDM_ENABLED=true`. This codebase does not ship NHA credentials and does not claim live gateway verification.

| Process | `ABDM_ENABLED` | `ABDM_MOCK_MODE` | Runtime |
| --- | --- | --- | --- |
| `NODE_ENV=production` | unset or `false` | `false` or unset | **disabled**. Startup does not require NHA credentials, callback secret, or callback JWT material. Outbound gateway calls return 503. Callbacks do not update `lastVerifiedAt`. HFR rows are not marked `REGISTERED`. |
| `NODE_ENV=production` | any | `true` | **startup fails**. Mock mode is not allowed in production. |
| `NODE_ENV=production` | `true` | `false` | **live**. Startup requires `ABDM_CALLBACK_SECRET`, client credentials for `ABDM_ENV`, and callback JWT verification material. |
| development / test | unset | unset or `true` | **mock**. Same local adapters as before. `liveAbhaVerification` is still false. |
| development / test | unset or `false` | `false` | **disabled**. No gateway calls. |
| development / test | `true` | `false` | **live**, subject to the same credential checks at call time. |

`GET /abdm/environment` reports `runtimeMode`, `integrationEnabled`, `mockMode`, and `liveAbhaVerification: false`.

Mock ABHA verification only runs in mock mode. Live mode returns **503** because real ABHA verification is not implemented.

**Consent Manager:** not implemented for real mode. With mock mode off, creating `REQUESTED` consents or PATCH transitions that imply an external CM grant/deny/revoke are rejected. Internal `DRAFT` records, list/read, and expiry jobs still work. This is not ABDM regulatory compliance.

### Gateway features when live mode is explicitly enabled

| Feature | Live mode | Notes |
| --- | --- | --- |
| Gateway session auth | Call is attempted | Requires sandbox/production client credentials. Not verified against NHA. |
| ABHA link-token request | Call is attempted | Requires credentials + configured HIP ID. Not verified against NHA. |
| HFR registry search | Partial | Requires explicit `ABDM_HFR_SEARCH_URL`. Not verified against NHA. |
| ABHA callback | Partial | JWT signature verification plus `ABDM_CALLBACK_SECRET`. |
| ABHA verification | Not implemented | Returns 503. `liveAbhaVerification` stays false. |

### Deferred / not implemented

- Full ABDM Consent Manager API (adapter returns 503 outside mock mode)
- Real HPR registry sync (503 outside mock mode)
- Real ABHA verify via gateway (503 in live mode)
- Production HFR/HPR registration workflows
- Care contexts, FHIR, health record exchange
- Official ABDM callback claim/schema hardening beyond configured RS256 + optional iss/aud (operator must align PEM/certs with the live gateway after NHA approval)

### Permissions

- `abdm:read` / `abdm:manage` — hospital config, HFR/HPR, ABHA
- `abdm:consent:read` / `abdm:consent:manage` — consent lifecycle

All ABDM queries are scoped by JWT `hospitalId`. Client-supplied hospital IDs are never trusted.

### Environment variables

See `.env.example` for all `ABDM_*` settings. Do not commit real credentials.

### Tests

```bash
npm run build
npm run audit:staff-routes
node scripts/test-abdm.cjs
```

`npm run audit:staff-routes` statically checks that staff JWT controllers declare `PermissionsGuard` and `@RequirePermissions` (no database or API required). Public auth, health, patient portal, ABDM callback, and Razorpay webhook controllers are exempt.

Requires the API running on port 3000 and a seeded database for `test-abdm.cjs`.
