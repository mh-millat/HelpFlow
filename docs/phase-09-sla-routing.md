# Phase 09 — Smart Routing and SLA

## Current implementation

- Organization settings store one IANA timezone and weekly local-hour ranges. UTC timestamps are stored in PostgreSQL. With an empty weekly schedule, targets use elapsed 24/7 minutes until hours are configured.
- SLA policies define first-response, resolution, and warning business-minute targets. New tickets are tracked against the newest enabled policy; public staff replies meet first response; resolution transitions complete or reopen tracking.
- Deadline calculation walks UTC minutes and evaluates each instant in the organization timezone, including DST transitions. Editing organization hours recalculates active deadlines from the time the settings change is saved. Historical completed/breached records are preserved.
- A periodic bounded database scan moves target records through warning/breach states using conditional updates. The database is the durable schedule; worker restarts re-scan overdue records. Breaches create ticket events and select a least-active active Supervisor for escalation, recording assignment history and an escalation marker.
- New tickets use deterministic least-active assignment across active Agents/Supervisors, breaking ties by user ID. With no eligible member the ticket remains unassigned and records a fallback history reason. Manual assignment changes also create history records.
- Tenant-scoped routing profiles add active state, capacity, ticket category skills, and language codes. Tickets carry an optional language. Eligible candidates must be under capacity and match configured skill/language constraints; the least-loaded capacity ratio wins with a stable user-ID tie break. Empty skills/languages mean unrestricted. No eligible profile leaves a durable, explainable unassigned fallback.
- Owner/Admin manage SLA policy and schedule; Supervisor/Agent read; supported assignment permission governs routing calls; Viewer/Customer cannot access SLA administration APIs.

## Remaining work and evidence

Add more service tests for scan idempotency/escalation and end-to-end profile persistence; current focused checks cover business minutes, closed-hour rollover, DST, capacity, skill/language matching, deterministic tie breaks, automation lifecycle, and role boundaries. Prisma format/validate/client generation, API TypeScript/build/lint, web TypeScript/lint, and 30 focused API tests passed. Live migration, scan/recovery under multiple workers, assignment fairness/concurrency, PostgreSQL integration, web tests/build, and manual browser review remain unverified or blocked by unavailable services/process spawning.
