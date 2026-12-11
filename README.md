# MediOS

Hospital operating system with separate frontend and backend applications in one repository.

```text
MediOS/
  frontend/          React + Vite app, assets and frontend environment files
    src/
    public/
    package.json
    vite.config.js
  backend/           Full NestJS hospital API from upstream/vishnu
    src/
    prisma/
    package.json
  integrations/
    whatsapp-prototype/  Preserved standalone WhatsApp API (not the main backend)
  package.json       Convenience commands; each app owns its dependencies/lockfile
```

## Frontend

```powershell
cd frontend
npm ci
npm run dev
```

From the repository root, `npm run dev`, `npm run build` and `npm run preview` forward to frontend. The frontend was imported from the `asmi` branch (38940c9) into this folder. Put any future frontend environment variables in `frontend/.env.local`.

## Backend

```powershell
cd backend
npm ci
npm run prisma:generate
npm run build
```

Configure `backend/.env` using `backend/.env.example` before starting the API or running database commands. The imported hospital backend uses its original Prisma 6 client and migration history. Run `npm run prisma:generate` in backend (not the prototype's `db:generate`). Node 22+ is required.

See [backend setup](backend/README.md) and [merge integration notes](backend/MERGE_NOTES.md). API: http://localhost:3000; Swagger: http://localhost:3000/api/docs. Frontend: http://localhost:5173. Most frontend modules still use local/mock data; merging the backend does not automatically connect them.

The standalone WhatsApp API and its Prisma 7 migrations are preserved in `integrations/whatsapp-prototype/`. The imported `asmi` frontend uses demo WhatsApp data and does not contain the earlier optional API inbox. Do not apply prototype migrations to the hospital database. Central authentication, permissions and WhatsApp data models require an explicit integration before connecting the inbox to the hospital backend.
