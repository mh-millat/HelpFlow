# Phase 02 authentication and organizations

## Account security

- Passwords use Node.js scrypt (`N=32768`, `r=8`, `p=1`) with a random per-account salt. Passwords are never returned or logged.
- Login creates a random 256-bit opaque session value. Only its SHA-256 digest is stored. The cookie is HttpOnly, `SameSite=Strict`, path `/`, and Secure in production. Sessions expire after 14 days; logout revokes the current database session; users can revoke other active sessions; password reset revokes all sessions.
- Mutating authentication routes require the exact configured `WEB_ORIGIN`. CORS is credentialed and limited to that origin.
- Registration, login, verification, reset, and invitation endpoints use atomic Redis rate limits and fail closed if Redis is unavailable.
- Email verification tokens expire after 24 hours. Password-reset tokens expire after 30 minutes. Both are random, single-use, and stored only as SHA-256 digests. Forgot-password and duplicate registration responses do not reveal whether an account exists.
- Login is allowed before verification so the user can reach the workspace; organization creation and invitation acceptance require a verified email.
- Suspended accounts cannot log in or use existing sessions. Account deletion is not exposed until the approved privacy/data-retention lifecycle is implemented.

## Email boundary

`EmailSender` is the provider-independent application adapter. The approved local development implementation is `DevelopmentEmailSink`, which writes messages beneath the ignored root `.local-emails/` directory. The files contain bearer links and must be treated as secrets. No email provider or sender domain is selected. The development sink deliberately refuses to run when `NODE_ENV=production`; deployment must configure an approved provider before production account mail is enabled.

The verification, reset, and invitation bearer tokens are put in URL fragments. Fragments are not sent in HTTP requests or referrer headers. The browser reads each fragment and submits the token in a POST body.

## Organization lifecycle

- Verified users can create multiple organizations and become Owner of each.
- Membership rows are unique per `(organizationId, userId)`. A PostgreSQL partial unique index permits at most one Owner per organization. All organization operations resolve the signed-in user against membership in the requested organization.
- An invitation is bound to one normalized email and organization, expires after seven days, can be revoked or declined, and can be accepted once only by a signed-in verified user with that email.
- Owner transfer is one transaction: the current Owner becomes Admin and the selected non-Customer member becomes Owner. The normal role update route cannot assign Owner. Owners cannot leave or be removed before transfer.
- Admin can only invite, change, or remove Agent and Viewer memberships. Admin cannot grant or alter Owner, Admin, or Supervisor roles.
- Audit records capture account lifecycle, organization, membership, invitation, and ownership actions without storing secrets, passwords, email tokens, session tokens, or invitation tokens.

## API routes

All API paths are under `/api/v1`.

| Method and path                                                   | Authentication         | Purpose                                   |
| ----------------------------------------------------------------- | ---------------------- | ----------------------------------------- |
| `POST /auth/register`                                             | Public                 | Create account and send verification mail |
| `POST /auth/verify-email`                                         | Public                 | Consume verification token                |
| `POST /auth/login`                                                | Public                 | Create session cookie                     |
| `POST /auth/logout`                                               | Session                | Revoke current session and clear cookie   |
| `GET /auth/me`                                                    | Session                | Current account profile                   |
| `POST /auth/profile`                                              | Session                | Update display name                       |
| `GET /auth/sessions`                                              | Session                | List current account's active sessions    |
| `POST /auth/sessions/:sessionId/revoke`                           | Session                | Revoke one of the caller's sessions       |
| `POST /auth/forgot-password`                                      | Public                 | Start account-enumeration-safe reset flow |
| `POST /auth/reset-password`                                       | Public                 | Consume reset token and revoke sessions   |
| `GET /organizations`                                              | Session                | List only the caller's memberships        |
| `POST /organizations`                                             | Verified session       | Create organization and Owner membership  |
| `PATCH /organizations/:organizationId`                            | Owner/Admin membership | Update organization name                  |
| `GET /organizations/:organizationId/members`                      | Matrix permission      | List scoped member directory              |
| `POST /organizations/:organizationId/invitations`                 | Owner/Admin membership | Send a role-limited invitation            |
| `GET /organizations/:organizationId/invitations`                  | Owner/Admin membership | List active invitations                   |
| `DELETE /organizations/:organizationId/invitations/:invitationId` | Owner/Admin membership | Revoke invitation                         |
| `POST /invitations/accept`                                        | Verified session       | Accept matching-email invitation          |
| `POST /invitations/reject`                                        | Verified session       | Decline matching-email invitation         |
| `PATCH /organizations/:organizationId/members/:memberId/role`     | Matrix permission      | Change an allowed member role             |
| `DELETE /organizations/:organizationId/members/:memberId`         | Matrix permission      | Remove allowed member                     |
| `POST /organizations/:organizationId/ownership-transfer`          | Owner membership       | Transfer organization ownership           |
| `DELETE /organizations/:organizationId/membership`                | Membership             | Leave organization unless current Owner   |

## One-time platform bootstrap

Platform Owner is separate from organization roles. Platform Support is disabled and no support access route exists. Provision the first platform owner only after an account has been registered and verified:

```sh
npm run build --workspace @helpflow/api
node apps/api/dist/commands/provision-platform-owner.js verified-user@example.com
```

The command requires a matching interactive confirmation, an active verified account, PostgreSQL access, and no previously provisioned platform owner. It takes a PostgreSQL advisory lock and writes an audit event. It contains no credentials. Keep `DATABASE_URL` out of shell history and shared logs.

## Migration and verification

The migration in `apps/api/prisma/migrations/20261221010000_auth_organization_foundation/` creates the Phase 02 identity, session, organization, membership, invitation, email-token, and audit tables. Apply it to a running development database with:

```sh
npm run db:migrate:dev
```

When PostgreSQL and Redis are available, run the full HTTP/database lifecycle suite with `HF_RUN_DATABASE_INTEGRATION=1 npm test`. GitHub Actions sets this flag, applies the committed migration with `npm run db:migrate:deploy`, and runs that suite using its PostgreSQL and Redis service containers. Without the flag, local unit tests do not attempt to connect to unavailable services.

Phase 02 unit authorization tests cover all six role policies, vertical restrictions, malformed organization IDs, and cross-organization denial. The opt-in database suite exercises actual registration, email verification, login/session reset/logout, invitations, expiry/revocation/rejection, tenant isolation, role enforcement, and ownership transfer. Browser visual/accessibility journeys remain manual.
