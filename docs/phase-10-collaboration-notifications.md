# Phase 10 — Team Collaboration and Notifications

## Implemented foundation

- Tenant-scoped support teams and memberships with Owner/Admin management and staff/Viewer read access. Membership targets are active organization Agents/Supervisors.
- Redis presence expires after 90 seconds and the team page refreshes it every 45 seconds. Typing indicators expire after 10 seconds. Ticket collision locks use Redis NX/EX and compare-and-delete release with a 30-second lease. Ticket paths are organization-scoped; Agents/Supervisors must be assigned to the ticket.
- Existing P05 reply read state remains in use. Internal note mentions validate active staff in the current organization and send a generic notification without exposing private note text or metadata.
- In-app notifications are scoped to the recipient and organization. Email preferences support enabled state and event filters. Unique organization/recipient/dedupe keys prevent duplicate records. A DB-backed worker claims deliveries conditionally, retries at most five times, recovers stale `SENDING` jobs, and stores a sanitized error class.
- Assignment, customer reply, SLA breach, and private mention paths create notifications. Responsive team/presence/notification and inbox collaboration controls use real APIs.
- Manual assignment changes and automatic routing now write compact audit events transactionally with ticket assignment and event history. Supervisor overrides are classified by structured reason; routing policy can constrain assignment to a tenant team. Assignment history and ticket timeline remain the handoff explanation.
- An assigned Agent or Supervisor can hand off a ticket to an active Agent/Supervisor in an organization team. The API verifies ticket scope, active target membership, and target-team membership before the serializable assignment transaction; the inbox captures a structured reason and records the team and reason in ticket and audit history.

## Remaining verification and gates

Focused unit tests cover organization-scoped team membership, Agent ticket scope for typing, notification deduplication, stale email-worker recovery selection, bounded/sanitized email delivery failures, and tenant-scoped team handoff. The API non-database suite currently passes 184 tests (3 skipped). Remaining acceptance requires PostgreSQL/Redis integration, concurrent lock/worker recovery checks, route-level permission tests, privacy serialization review, and browser tests. The approved Q-004 email design selects only the provider-independent adapter and local development sink; production email delivery still requires provider configuration. API/web typechecks and lint, API build, Prisma validation/generation, and web tests passed; web build/browser behavior remain unverified because of `spawn EPERM` and missing browser tooling.
