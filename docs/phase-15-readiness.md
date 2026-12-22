# Phase 15 — Final Quality and Production Readiness

## Evidence inventory

- API unit tests use Vitest threads successfully. The latest non-database API suite reports 184 passed and 3 skipped across 31 passing files; the health integration is excluded because Redis at `127.0.0.1:6379` is unavailable. A full run without Redis failed during health integration teardown.
- Web component tests (2), TypeScript and ESLint passed. A production build compiled but Next.js could not start its TypeScript subprocess (`spawn EPERM`); the same known environment failure is not repeatedly retried.
- Prisma schema validation and client generation passed with a temporary format-valid local `DATABASE_URL`. PostgreSQL is unavailable; migrations and database-backed constraints are NOT VERIFIED.
- Current changed-code checks: API build/typecheck, changed API-file ESLint, web typecheck, web tests (2), changed-file Prettier check, Prisma validation and client generation PASSED. Whole-workspace lint reported `Pages directory cannot be found at .`; default Vitest workers failed with `spawn EPERM`, while thread-pool unit suites ran. Web build remains unverified due the previously recorded Next.js subprocess `spawn EPERM` failure.
- Redis, object storage, AI provider, email sender, payment provider, official messaging provider, and deployment environments are not configured. Their integrations are NOT VERIFIED or provider-gated as documented in ANSWER.md.

## Deployment preparation and blockers

Q-026 prefers Vercel for the web app, managed PostgreSQL/Redis, compatible NestJS API/worker hosting and managed object storage, but no accounts, region, domain, secrets or operational owner are configured. Keep Docker Compose development reproducible. Before production, configure environment secrets, TLS, migrations/rollback, worker/queue alarms, backups and a successful restore drill. No production deployment is claimed.

Q-027 approves a workload-first baseline but no staging service is available. `scripts/performance-baseline.mjs` provides a repeatable read-only HTTP workload (4 concurrent workers for 30 seconds by default; 10% `/health`, 10% `/ready`, 80% tenant member reads) and records latency percentiles, throughput and failures. It requires a dedicated scoped API key and authorized staging API. The runner is NOT YET EXECUTED; its scenario omits browser rendering, database internals, queue throughput and resource consumption. No baseline, availability or recovery objectives have been measured or claimed. Extend and run representative database/queue/resource/browser workloads in staging before proposing owner-reviewed targets.

## Required final verification

The project is not production-ready until blocked tests/services are provisioned, all outstanding phase tasks in TASK.md are implemented, database migrations and tenant constraints are exercised, end-to-end journeys and security review pass, and owner/legal/provider decisions recorded in ANSWER.md are satisfied. This document records prerequisites, not completion evidence.

## Latest continuation verification (2026-12-22)

- **PASSED:** API and web TypeScript checks via `npm run typecheck --workspaces --if-present`; API production build; Prisma schema validation and client generation using a format-valid local URL (no database connection).
- **PASSED:** focused SLA routing/scan tests: 10 tests, including business-hour, channel, priority, deterministic assignment and fallback constraints.
- **PASSED:** non-database API tests: 31 files, 184 passed, 3 skipped; web tests: 1 file, 2 passed using Vitest threads.
- **PASSED:** API/web TypeScript, API production build, API/web lint (Next rule printed a `Pages directory cannot be found at .` warning while commands exited successfully), Prisma validation/client generation, and `git diff --check`.
- **BLOCKED:** Docker Compose config check; Docker CLI is not installed (`'docker' is not recognized`).
- The performance runner was not executed because no authorized staging API or dedicated load key is available. The full API-suite Redis teardown failure and Next.js `spawn EPERM` web build/worker failures remain unresolved.

## Local static security review (2026-12-22)

This review records code-level controls visible in the current checkout. It is not a penetration test, dependency audit, or comprehensive security sign-off.

- **Session and request origin:** `apps/api/src/auth/auth.guard.ts` hashes session/API-key tokens before lookup, checks expiry/revocation and active users, and requires the configured web origin for state-changing cookie-session requests. `origin.guard.ts` applies the configured origin check to guarded write controllers. API-key secrets are returned once; stored keys use a hash and list responses select metadata only. Create, revoke, and rotate pair their audit events in database transactions. **Review limit:** browser cookie behavior, CSRF attempts, live persistence, and race behavior need database/browser acceptance.
- **Tenant authorization:** organization-scoped service queries, route permission metadata, organization guards, and composite Prisma relations are present; scoped denial cases are covered by unit tests. **Review limit:** database constraint and cross-tenant integration tests require PostgreSQL.
- **Files:** ticket attachment type, signature, size, filename, tenant scope, quarantine, integrity digest, and authorized download checks are implemented in `ticket-attachments.service.ts`. `malware-scanner.ts` fails closed if ClamAV is absent, unavailable, or returns an invalid verdict. **Review limit:** private object storage and scanner are not provisioned here, so no live upload/scan/download acceptance is claimed.
- **Asynchronous work and integrations:** bounded retries/recovery and tenant-scoped delivery state are implemented for workers; webhook delivery uses signed requests and bounded attempts. **Review limit:** Redis and provider endpoints are unavailable, so worker concurrency and live delivery are unverified.
- **Repository scan:** no application use of `dangerouslySetInnerHTML`, `new Function`, or direct `eval` was found; Redis uses of `eval` execute fixed Lua scripts. This narrow text scan does not prove absence of injection or other vulnerabilities.
- **Not assessed or accepted:** live Socket.IO transport, production deployment configuration, infrastructure/IAM, browser accessibility, dependency vulnerability status, external provider behavior, full threat-model coverage, and adversarial penetration testing.

## Demo walkthrough

The repeatable local portfolio script is in [demo-walkthrough.md](demo-walkthrough.md). It uses fictional data and the ignored local email sink. The routes were checked against the app router.

## Local verification refresh (2026-12-22)

- **API & integration tests:** `HF_RUN_DATABASE_INTEGRATION=1` API suite passed (37 files, 194 tests) against live PostgreSQL (`127.0.0.1:15432`), Redis (`127.0.0.1:6379`), SeaweedFS (`127.0.0.1:8333`), and ClamAV (`127.0.0.1:3310`), including `widget.integration.spec.ts` (HTTP + Socket.IO widget delivery) and `ticket-attachments.integration.spec.ts` (clean PDF upload/download + EICAR rejection).
- **Web & responsive browser verification:** `npm run build --workspace @helpflow/web` passed (28/28 routes). Headless Chrome CDP verification across 21 routes at Mobile (`375x812`), Tablet (`768x1024`), and Desktop (`1440x900`) passed all 63 checks with 0 uncaught runtime errors, 0 empty renders, and 0 horizontal overflow.
- **Local performance baseline (Q-027):** Executed `scripts/performance-baseline.mjs` against local `apps/api/dist/main.js` + PostgreSQL + Redis (10.006s, concurrency 4, 10% `/health`, 10% `/ready`, 80% `GET /api/v1/organizations/:id/members` with a temporary `VIEWER`/`members.read` key): **3,040 requests**, **0 errors**, **303.82 req/s**, overall **p50 14.50 ms**, **p95 19.90 ms**, **p99 23.57 ms** (`/health` p50 1.37 ms / p95 2.24 ms; `/ready` p50 3.14 ms / p95 4.52 ms; members read p50 15.15 ms / p95 20.41 ms). This is a single-machine local baseline only, not a staging or production SLA/capacity claim.
- **Dependency audit:** `npm audit --audit-level=high` passed with **0 vulnerabilities** after adding a `mysql2` (`^3.27.0`) override in root `package.json` for `prisma@7.10.1` (resolving `GHSA-f763-mv98-7rv9` without downgrading Prisma).
- **Production configuration review:** Express `trust proxy` remains `false` by default (preventing `X-Forwarded-For` spoofing until reverse-proxy hop topology is configured under Q-024g). Session cookies enforce `httpOnly: true`, `sameSite: 'strict'`, and `secure: true` when `NODE_ENV=production`. CORS is restricted to `WEB_ORIGIN`, except `/api/v1/widget` which validates verified non-deleted `OrganizationDomain` origins. All database, Redis, BullMQ worker, and periodic scan services implement `OnModuleDestroy` with `app.enableShutdownHooks()`.
