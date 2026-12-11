# Backend merge integration

## Subsequent frontend update

The frontend was subsequently replaced with the complete frontend snapshot from origin/asmi (38940c9), relocated into frontend/. This supersedes the frontend compatibility and pre-merge preservation statements below: the optional API inbox and VITE_WHATSAPP_MODE switch are no longer in the active frontend. The hospital backend and archived prototype remain intact. The imported frontend production build passes; real API integration remains a separate task.

The unrelated-history merge imports upstream/vishnu's hospital backend into backend/ and retains main's frontend/ unchanged. The repository root contains convenience commands, documentation and GitHub workflows.

## Backend ownership and data

The hospital backend owns the canonical Prisma 6 schema, all original migrations, Nest modules, auth/session guards, audit logging, jobs, notification outbox and worker. Its Docker build context is backend/: run docker compose from that directory. GitHub Actions now runs backend commands from backend/ and caches backend/package-lock.json.

The earlier standalone WhatsApp implementation is preserved under integrations/whatsapp-prototype/ with its own package.json, Prisma 7 schema, configuration and tests. It is not imported into the hospital API and must use a separate database. Its Conversation/Message/SendJob models do not match the hospital backend's WhatsAppConversation/WhatsAppMessage/Job models. Combining migration histories would create disconnected sources of truth.

## Frontend compatibility

- Existing demo screens and the updated frontend remain unchanged.
- The current frontend AuthContext uses mock authentication. The imported backend instead uses session-backed JWTs with real hospital users and colon-separated RBAC permission names. A mock user or an offline prototype token cannot authenticate to it.
- Hospital API runs at localhost:3000 with no global /api prefix; Swagger is /api/docs. The prototype uses localhost:3001/api. Do not globally redirect the prototype WhatsApp client to the hospital API: those endpoints are not implemented there.
- WhatsApp API mode still connects only to the preserved prototype. Leave demo mode enabled until the inbox is ported to the hospital's real guards, data model, patient resolution and durable notification jobs.

## Commands

From the root: npm run dev, npm run build, npm run dev:backend, npm run build:backend, npm run start:backend, npm run worker:backend and npm run test:backend.

From backend: npm ci, npm run prisma:generate, npm run build, npm run start:dev. Configure backend/.env first for database operations. Docker Compose requires POSTGRES_PASSWORD. No existing database was migrated or seeded during conflict resolution.

The imported backend remains on Prisma 6 intentionally to preserve its contracts and extensive tests using @prisma/client. A coordinated Prisma 7 migration is a separate task; do not reuse the prototype's Prisma configuration or generated client in this backend.

## Merge verification

- Frontend production build passed; frontend files are unchanged relative to pre-merge main.
- Imported backend Prisma generation, schema validation, Nest build and staff-route authorization audit passed.
- Existing Jest run: 262 suites / 1,664 tests passed. It used a deliberately unreachable local test database URL with optional DB checks, so this does not verify migrations or database-backed flows. No real database was touched.
- Archived prototype: TypeScript build and all 9 checks passed, including the local HTTP test.
- All incoming source files are preserved apart from explicit monorepo configuration/documentation changes and line-ending normalization. All 67 migration files retain the exact original Git blob contents; .gitattributes protects their checksums on Windows/Linux.
- Backend installation reports 33 dependency advisories (27 moderate, 4 high, 2 critical) in the incoming lockfile. These need a separate dependency review; no forced major-version upgrade was applied during conflict resolution.
- Docker/PostgreSQL, live providers and frontend-to-hospital-backend workflows remain unverified. Conflicts are staged as resolved; the merge is not committed or pushed.
