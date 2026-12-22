# Phase 08 — Automation and Workflow Builder

## Implemented

- Tenant-composite rules, immutable version snapshots, and unique organization/rule/event executions.
- Organization-scoped list/create/partial update, versions, executions, dry-run, and failed-execution retry APIs. Owner/Admin manage; Supervisor/Agent read; Viewer/Customer have no automation access.
- Ticket created and priority changed triggers. Bounded conditions inspect priority, status, category, and assignment state. Actions set priority, add an organization tag, or assign an active organization Agent/Supervisor.
- BullMQ workers retry with exponential backoff. PostgreSQL execution rows are durable and a periodic scan dispatches queued records after Redis recovers. Stable job IDs prevent duplicate queue jobs. Failure records can be retried by authorized staff.
- Responsive staff editor offers trigger/condition/action editing, draggable action ordering, rule version creation, dry-run preview, execution and version history, and retry controls.

## Remaining acceptance work

The README requires a limited set of triggers, conditions, and actions and does not specify branching; this implementation uses AND conditions and an ordered draggable action path. Comprehensive integration tests for CRUD, versions, worker retry/exhaustion, restart recovery, and concurrent dispatch remain. PostgreSQL and Redis are unavailable, so migration, queue recovery, and end-to-end execution are not verified. Six focused service tests and six-role permission matrix coverage passed (25 tests total in the focused run). API TypeScript/build/lint, web TypeScript/lint, and the subsequent 28-test focused run including SLA calculation tests passed. Web tests/build and browser review remain unverified. Prisma validation/client generation subsequently passed with a temporary local-format `DATABASE_URL`.
