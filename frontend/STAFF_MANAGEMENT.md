# Staff management

Open **Staff management** in the staff sidebar, or visit `/staff/settings/staff`.
This screen uses the hospital API and PostgreSQL; it has no mock or local-storage
staff records. See [AUTHENTICATION.md](AUTHENTICATION.md) for API configuration.

## Permissions and account lifecycle

- `users:read` enables the page and paginated staff list.
- `users:manage` enables creation, profile updates and activation/deactivation.
- `roles:read` is additionally required to load role choices. Only roles whose
  permissions the current user already holds are offered; the API also enforces
  that restriction for account creation and role changes.
- `branches:read` loads branch names and assignment choices. Only active branches
  in the current user's scope are offered. Branch-scoped operators cannot widen
  a staff account to hospital-wide access.
- A user can edit their own profile, but must ask another administrator to change
  their role, branch or status through this screen.
- Creating a staff account requires an email and initial password of at least
  eight characters. Share that password securely. The browser does not persist
  the entered password after the creation dialog is closed.
- Deactivation preserves the staff record and revokes its sessions. Reactivation
  permits a new login. Role and branch changes also revoke existing sessions.
  There is no delete-account action.

## API connections

| Screen action | Endpoint |
| --- | --- |
| Search, status filters, pagination | `GET /users?search=...&status=...&page=...&limit=20` |
| Role choices | `GET /roles` |
| Branch choices | `GET /branches` |
| Create account | `POST /users` |
| Save details | `PATCH /users/:id` |
| Save role | `PATCH /users/:id/role` |
| Save branch | `PATCH /users/:id/branch` |
| Activate/deactivate | `PATCH /users/:id/status` |

Profile, role and branch are separate save operations matching the backend APIs;
each section reports success or failure independently. Failed writes are not
automatically retried. The API determines hospital/branch scope from the session.
List failures have a retry action, and failed catalogue requests do not hide
otherwise accessible staff records. A read-only user sees no management controls.

## Verification

Run `npm test` and `npm run build` in `frontend`. Backend delegation regressions
are in `backend/src/users/users.service.delegation.spec.ts`; existing staff
integration tests require a migrated PostgreSQL database.

With the local API running, verify account creation, duplicate-email rejection,
profile changes, search, role/branch reassignment, inactive-login rejection and
reactivation. Reload after an update to confirm persistence. Do not use real
staff or patient data for development tests.

This feature does not include branch creation, custom role/permission editing,
password reset/invitation emails or staff attendance. Those are separate flows.
