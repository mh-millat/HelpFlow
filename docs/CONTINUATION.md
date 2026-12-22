# HelpFlow continuation state

The owner-approved Consolidated Owner Decisions Addendum is preserved in root `ANSWER.md`. The subsequent owner request explicitly authorizes implementation across the remaining approved project scope. Existing answers must remain unchanged.

## Current implementation state

HF-P14-01 through HF-P14-05 have provider-independent implementation foundations in the repository: OIDC architecture, branding and verified-domain management, recoverable organization deletion, staff-reviewed local AI, and co-browsing consent/authorization/audit controls. Custom roles, TOTP MFA, API keys, signed webhooks, audit controls, and configurable retention remain. The explicit scope gates remain: no OIDC provider/issuer or sandbox, no custom-host activation, no co-browsing capture/transport, no external AI processing of real customer data, and no automatic customer replies.

Q-012-approved secure ticket attachments are implemented with quarantine, signature/MIME checks, fail-closed malware scanning, private storage, authorization, integrity checks, and customer/staff UI. Upload runtime requires private S3-compatible storage and a provisioned ClamAV scanner. The API attachment unit tests are included in the current non-database suite.

The latest verified evidence is: API suite 35 files/192 passed with database integration enabled; web tests 2 files/4 passed; workspace typecheck/lint passed (lint retains the existing Next pages-directory warning); formatting and dependency audit passed; API and Next.js production builds passed. PostgreSQL/Redis health, auth/organization, automation worker, and authenticated Socket.IO integrations passed. Anonymous widget, external-service, and browser acceptance limits remain as recorded below.

## Latest continuation

HF-P09-07 routing policy, supervisor override reasons, and routing history are implemented. HF-P10 team handoff revalidates destination membership transactionally and records destination/reason in history. Manual and automatic assignment create transactional audit events. API-key create, revoke, and rotate commit with audit events atomically. CSAT audit payload uses supported `AuditEvent` fields. Tests for these areas are included in the latest 184-pass non-database suite.

Phase 15 now includes a local fictional-data demo walkthrough and a bounded static security review in `docs/demo-walkthrough.md` and `docs/phase-15-readiness.md`. The walkthrough routes were checked against the app router. It has not been executed in a browser or against a live database. The security notes document source-level controls and explicit review limits; they are not comprehensive security acceptance. Operations procedures are in `docs/operations-runbook.md`.

## Remaining closure

The remaining approved work requires unavailable services, external provider/account decisions, or browser/staging/security acceptance. No code-only local implementation gap remains identified in TASK.md. Do not fabricate evidence or bypass ANSWER.md gates; resume blocked acceptance when its dependencies become available.

## External and environment blockers

- Local PostgreSQL and Redis are available and healthy; all 18 migrations and all API auth/organization integration tests passed. Multi-worker/recovery behavior and broader real persistence flows remain NOT VERIFIED.
- Socket.IO packages are absent and prior registry access failed with `ENOTCACHED`; website live chat and widget live transport remain BLOCKED.
- Production email, additional channel, billing, and OIDC provider integrations remain gated by Q-004/Q-022/Q-023/Q-024b and unavailable credentials/sandboxes.
- External AI processing of real customer data remains gated by Q-014/Q-016; auto-replies remain disabled.
- Custom-domain host routing, co-browsing capture, IP enforcement, and legal/backup expiry claims remain gated by recorded Q-024/Q-025/Q-026 decisions.
- Comprehensive adversarial security review, browser/accessibility/E2E acceptance, production deployment, backup/restore drill, and performance baseline require unavailable browser tooling, infrastructure, staging, scoped credentials, or owner-approved operational decisions.
- The web production build now passes when run with host process access; the earlier `spawn EPERM` no longer blocks it. Q-027 still requires representative measured workloads before numeric targets; no staging service or resource telemetry is provisioned.

## Owner decision handling

Do not edit prior answers. Q-021 baseline definitions are approved (option A), but production authority remains limited by documented formula boundaries and measured evidence. Q-022 defers billing provider/commercial enforcement. Q-026 provides a deployment direction without accounts or regions. Q-027 requires measured baselines. Record any genuinely new blocking owner choice in `QUESTION.md` and continue unrelated authorized work.

## API development startup verification (2026-12-22)

The API inherited `noEmit: true` from the root TypeScript base config while Nest watch expected `apps/api/dist/main.js`. The API tsconfig now explicitly enables emission; existing `outDir: ./dist` and Nest watch command remain unchanged. API build emitted `dist/main.js`; watch mode compiled with zero errors and started successfully; `/health` returned HTTP 200. Later local infrastructure verification also passed PostgreSQL/Redis readiness and auth/organization integration.

## UI redesign continuation (2026-12-22)

The shared visual system follows the supplied reference with a premium light workspace, dark navy sidebar, purple active states, consistent controls and surfaces, and responsive behavior. Feature routes without a legacy shell use role-filtered navigation from read-only organization membership data; server authorization remains authoritative. Analytics cards and charts present existing API response data. The global layout provides the responsive HelpFlow footer and secure external developer portfolio link. Bootstrap and Sass were removed from the web workspace; Tailwind CSS 4 is the only CSS framework. The attached dashboard image and `images/design.png` were reviewed. The original Q-001 answer is preserved, and its later Tailwind-only follow-up is recorded in `ANSWER.md`. The Next.js production build now passes; browser/accessibility acceptance remains unverified because no browser automation tool or browser executable is installed.

## Local environment configuration (2026-12-22)

The root `.env.example` retains the supplied development values. Root `.env` and workspace `.env.*` files remain ignored, with `.env.example` explicitly allowed. API schema now recognizes `EMAIL_SINK_DIR`; the web Next config validates `NEXT_PUBLIC_API_URL` and rejects malformed URLs or embedded credentials. `apps/web/.env.example` documents the web-local override. AI, scanner, encryption-key, and OIDC variables remain commented; S3 example values are commented because Compose does not start an S3-compatible service. `docs/local-development.md` documents PostgreSQL/Redis startup and optional private S3-compatible setup. Focused environment tests were added for these validations; no actual `.env` file was edited.

## Local infrastructure and database verification (2026-12-22)

The root `.env` already existed and was preserved. Its database URL matched Compose credentials/database and host port 15432; Redis URL matched host port 6379. The comparison was reported as boolean results only, without printing values. Compose validation passed. PostgreSQL and Redis are healthy; `pg_isready` accepted connections and Redis `PING` returned `PONG`.

`npm run db:validate` passed and `npm run db:generate` generated Prisma Client 7.10.1. `npm run db:migrate:deploy` applied all 18 migrations. PostgreSQL rejected UTF-8 BOMs at the start of the first SQL statement in migrations `20261221040000_realtime_message_state` and `20261221050000_knowledge_base`; the BOMs were removed and Prisma marked the failed attempts rolled back before deployment was retried successfully.

The first auth/organization run exposed the actual failure: `RedisService` used `lazyConnect` with offline queuing disabled, but no code initiated the Redis connection. Registration therefore failed in its rate limiter before creating or sending a verification email. Redis now connects on service construction and queues initial commands until ready. The integration fixture also now asserts registration succeeds, matches sink messages by recipient and exact subject, and uses a unique forwarded test IP so repeated runs do not exhaust shared IP-based limits. Invitation subject expectations now match the adapter's generated subject. No production rate limit, token, expiration, or organization behavior was changed.

The three auth/organization integration tests pass. The complete API suite passed with database integration enabled (35 files, 192 tests). API and web tests pass (web: 2 files, 4 tests). Workspace typecheck, lint, and Prettier checks passed; lint emitted the existing Next pages-directory warning. The web production build completed when run with host process access. The health integration fixture uses host port 15432 and Compose credentials. No fake production data was seeded.

Socket.IO packages are now installed at matching NestJS/Socket.IO versions. The authenticated gateway uses exact `WEB_ORIGIN` checks, active database sessions, Redis connection limits, tenant/ticket room checks, and staff/customer audience separation. Staff and authenticated customer ticket views refresh from the existing authorized HTTP API after persisted reply events. A live integration test passed for session auth, wrong-origin denial, cross-tenant denial, public delivery, and internal-note privacy. The API production process reached `/ready` with database and Redis healthy; Redis showed the active BullMQ automation worker. A live worker integration test persisted an automation execution, consumed it through BullMQ/Redis, and verified its database action.

The local Docker image inventory has only PostgreSQL and Redis; no S3-compatible or ClamAV image/container is present. `.env` has no S3/scanner configuration. No S3 object lifecycle or malware scan was claimed. The anonymous website widget/session flow remains unimplemented; Q-011 production activation requires verified domains and expiring scoped tokens. Browser-based responsive/accessibility review is unavailable because this environment has no browser executable or browser automation tool.

## Final verification refresh (2026-12-22)

- **Migrations & local services:** All 19 Prisma migrations (including `20261222200000_widget_identity_linking`) are applied and up to date. Local Docker Compose services are running (`postgres` on `127.0.0.1:15432`, `redis` on `127.0.0.1:6379`, `seaweedfs` on `127.0.0.1:8333`, `clamav` on `127.0.0.1:3310`).
- **Tests & quality gates:** `HF_RUN_DATABASE_INTEGRATION=1` API suite passed (37 files, 194 tests, including `widget.integration.spec.ts` HTTP + Socket.IO and `ticket-attachments.integration.spec.ts` against SeaweedFS + ClamAV), web suite passed (2 files, 4 tests), workspace typecheck passed, ESLint passed with 0 warnings, Prettier format check passed, API build passed, and Next.js production build passed (28/28 routes).
- **Browser & performance baseline:** Headless Chrome CDP verification across 21 routes × 3 viewports (375x812, 768x1024, 1440x900) passed 63/63 checks with 0 runtime errors and 0 horizontal overflow. Local `scripts/performance-baseline.mjs` (10s, concurrency 4) recorded 3,040 requests, 0 errors, 303.82 req/s, p50 14.50 ms, p95 19.90 ms, p99 23.57 ms.
- **Audit & remaining gates:** `npm audit --audit-level=high` passed with **0 vulnerabilities** (resolved `mysql2 <=3.24.6` via `^3.27.0` override in `package.json`, verified compatible with `prisma@7.10.1`). External provider integrations (Q-004 email, Q-014/Q-016 AI, Q-022 billing, Q-023 channels, Q-024b OIDC), custom-host routing / co-browsing capture / IP policies (Q-024d/f/g), permanent org purge (Q-025), and production deployment/backup-restore drills (Q-026) remain gated by owner/deployment approvals and external credentials.
