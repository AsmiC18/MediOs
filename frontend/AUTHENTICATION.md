# Staff authentication integration

Login is connected to the hospital backend. The frontend no longer accepts arbitrary credentials through a mock user.

## Configuration

For local development, copy frontend/.env.example to frontend/.env.local. The default development API is http://localhost:3000. For Vercel, set VITE_API_BASE_URL to the deployed HTTPS backend origin and redeploy. Do not append /api: the backend's auth and users routes have no global prefix. Configure backend CORS_ORIGINS to allow the actual frontend origin. No backend or database is deployed by the frontend build.

Run the backend with migrated PostgreSQL and an existing active staff account. The demo admin exists only after explicitly running the development seed with SEED_ADMIN_PASSWORD; there is no hardcoded frontend credential. Login requires hospitalCode, email and password. Production registration remains administrator-managed; no bootstrap secret is sent to the browser.

## Flow

1. POST /auth/login submits the three credentials.
2. GET /users/me loads the authenticated profile and real permission names.
3. Access tokens remain in memory. Only the refresh token is retained in sessionStorage for tab reloads; no passwords or serialized user profiles are stored. Closing the tab normally clears sessionStorage (browser session restore can retain it). Use Sign out on shared devices.
4. Reload and expired-token requests use POST /auth/refresh and replace both tokens. Concurrent requests share one rotation within the tab. Avoid duplicating authenticated tabs: some browsers copy sessionStorage into a duplicated tab, which can trigger backend refresh reuse detection.
5. Protected staff routes and navigation use backend colon-separated permissions. Session/profile checks run each minute while visible and when returning to the tab. The backend remains responsible for authorization on all API requests.
6. Sign out calls POST /auth/logout and clears local state. If revocation cannot be confirmed, the sign-in screen displays a warning.

Browser JavaScript can access sessionStorage, so this is not equivalent to an HttpOnly-cookie session. A future backend-for-frontend/cookie integration can improve resistance to token theft through injected scripts. Do not store these tokens in URLs or logs.

The [OPD patient queue](OPD.md) also uses these authenticated requests and requires `opd:read`/`opd:manage` permissions, with `scheduling:read` to select appointments for check-in.

## Scope

Authentication, [staff management](STAFF_MANAGEMENT.md), [patient registration/search/profiles](PATIENTS.md), [appointment scheduling](SCHEDULING.md), and [staff rosters/leave/doctor links](WORKFORCE.md) are connected to the backend. [Bed management, emergency and attendance](DEMO_SIX_FEATURES.md) now also use real APIs. Staff management is available at `/staff/settings/staff` for users with `users:read`; changes also require `users:manage`. Billing and other hospital modules still need their own API integration and may display demo data. Signup now explains account provisioning instead of suggesting that a patient registration form creates staff accounts. The unused duplicate mock auth provider was removed. WhatsApp routes receive no permission grant.

The authenticatedRequest helper in services/authService.js is the entry point for future protected API calls. It retries once after an explicit 401, does not refresh on 403, and does not retry network-failed writes automatically.

## Verification

Run npm test in frontend for focused service checks (mock HTTP transport). Run npm run build for the production bundle. These checks do not prove real credentials or database connectivity. End-to-end verification requires a running backend/PostgreSQL: reject unknown credentials, sign in an active account, verify protected routes and permissions, reload, rotate tokens, sign out and verify the revoked token is rejected.
