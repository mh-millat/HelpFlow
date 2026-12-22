# Phase 10 — Team Collaboration and Notifications

## Implemented foundation

- Tenant-scoped support teams and memberships with Owner/Admin management and staff/Viewer read access. Membership targets are active organization Agents/Supervisors.
- Redis presence expires after 90 seconds and the team page refreshes it every 45 seconds. Typing indicators expire after 10 seconds. Ticket collision locks use Redis NX/EX and compare-and-delete release with a 30-second lease. Ticket paths are organization-scoped; Agents/Supervisors must be assigned to the ticket.
- Existing P05 reply read state remains in use. Internal note mentions validate active staff in the current organization and send a generic notification without exposing private note text or metadata.
- In-app notifications are scoped to the recipient and organization. Email preferences support enabled state and event filters. Unique organization/recipient/dedupe keys prevent duplicate records. A DB-backed worker claims deliveries conditionally, retries at most five times, recovers stale `SENDING` jobs, and stores a sanitized error class.
- Assignment, customer reply, SLA breach, and private mention paths create notifications. Responsive team/presence/notification and inbox collaboration controls use real APIs.

## Remaining verification and gates

Add route-level tenant/permission tests, team member CRUD tests, lock expiry/concurrency tests, stale email worker recovery tests, and privacy serialization tests. PostgreSQL/Redis integration and browser tests are unavailable. The approved Q-004 email design selects only the provider-independent adapter and local development sink; production email delivery needs provider configuration and is not verified. After the latest team, mention and collaboration edits, Prisma validation/generation, API/web TypeScript, API/web lint, and 33 focused API tests passed. API build also passed. Web tests/build are unverified because earlier child-process `spawn EPERM` failures are known.
