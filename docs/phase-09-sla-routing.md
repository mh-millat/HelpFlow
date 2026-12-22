# Phase 09 — Smart Routing and SLA

## Current implementation

- Organization settings store one IANA timezone and weekly local-hour ranges. UTC timestamps are stored in PostgreSQL. With an empty weekly schedule, targets use elapsed 24/7 minutes until hours are configured.
- SLA policies define first-response, resolution, and warning business-minute targets. New tickets are tracked against the newest enabled policy; public staff replies meet first response; resolution transitions complete or reopen tracking.
- Deadline calculation walks UTC minutes and evaluates each instant in the organization timezone, including DST transitions. Editing organization hours recalculates active deadlines from the time the settings change is saved. Historical completed/breached records are preserved.
- A periodic bounded database scan moves target records through warning/breach states using conditional updates. The database is the durable schedule; worker restarts re-scan overdue records. Breaches create ticket events and select a least-active active Supervisor for escalation, recording assignment history and an escalation marker.
- New tickets use deterministic least-active assignment across active Agents/Supervisors, breaking ties by user ID. With no eligible member the ticket remains unassigned and records a fallback history reason. Manual assignment changes also create history records.
- Tenant-scoped routing profiles add active state, capacity, ticket category skills, and language codes. Tickets carry an optional language. Eligible candidates must be under capacity and match configured skill/language constraints; the least-loaded capacity ratio wins with a stable user-ID tie break. Empty skills/languages mean unrestricted. No eligible profile leaves a durable, explainable unassigned fallback.
- Organization routing policy can restrict assignment to a tenant-scoped support team, conversation source (`PORTAL`/`STAFF`), ticket priorities, and configured local business hours. A policy mismatch leaves the ticket unassigned and records `ROUTING_POLICY_FALLBACK`; an empty weekly schedule means 24/7. Supervisor manual assignment requires a structured override reason, recorded in assignment history and the ticket timeline.
- Owner/Admin manage SLA policy and schedule; Supervisor/Agent read; supported assignment permission governs routing calls; Viewer/Customer cannot access SLA administration APIs.

## Verification and remaining limits

Focused SLA tests cover timezone and DST arithmetic, closed-hour rollover, business-hours routing, channel/priority constraints, skill/language/capacity filtering, stable tie breaks, round-robin selection, conditional-update race suppression, and breach fallback when no Supervisor exists. Current focused suite: 10 passed. API/web typechecks, API build/lint, web lint, Prisma validate/generate also passed. Live migration constraints, multi-worker recovery, PostgreSQL-backed assignment fairness/concurrency, and browser acceptance remain unverified because services and browser tooling are unavailable.
