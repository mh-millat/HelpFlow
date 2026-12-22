# Phase 15 — Final Quality and Production Readiness

## Evidence inventory

- API unit tests use Vitest threads successfully. The latest full API suite reported 117 passing and 3 skipped; the health integration suite failed during teardown because Redis at `127.0.0.1:6379` is unavailable. The focused governance suite passed (5 tests), including CSV formula-injection neutralization.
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
- **PASSED:** focused API run: 4 files, 20 tests (automation, custom roles, TOTP MFA, organization MFA policy) using Vitest threads.
- **PASSED:** web tests: 1 file, 2 tests using Vitest threads.
- **PASSED:** repository-wide Prettier check after formatting four files; workspace API/web lint commands (Next rule printed a `Pages directory cannot be found at .` warning while commands exited successfully); direct ESLint for the new workload runner; `node --check scripts/performance-baseline.mjs`.
- **BLOCKED:** Docker Compose config check; Docker CLI is not installed (`'docker' is not recognized`).
- The performance runner was not executed because no authorized staging API or dedicated load key is available. The previously recorded full API-suite Redis teardown failure and Next.js `spawn EPERM` build failure remain unresolved and were not re-run.
