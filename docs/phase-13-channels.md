# Phase 13 — Multi-channel Integrations

## Provider-neutral channel foundation

`OrganizationChannel` describes a tenant-owned connection by channel kind, provider, status, safe display configuration and an optional secret-manager reference. It does not persist credential material. `ChannelProviderEvent` is tenant and channel scoped, with a composite foreign key and a unique provider event key for future replay protection. The Owner/Admin connection inventory API returns an explicit projection that excludes secret references and configuration, and the UI displays connection status from persisted records.

## Activation gates

Website chat remains the initial customer channel, but Phase 05 live socket/widget transport is still blocked by unavailable Socket.IO dependencies. No polling substitute is presented as real-time chat. Production email sender/provider remains unselected under Q-004. Q-023 requires a separately approved official channel and, for WhatsApp, official access and regional availability. Therefore this phase has no active external adapters, webhook signature validation, inbound message ingestion, retry dispatcher or unified inbox delivery diagnostics. Those are not verified or claimed.

## Evidence

- Channel list service test verifies organization scoping and that credential/configuration fields are omitted.
- Six-role permission assertions restrict channel inventory to Owner/Admin.
- Prisma validation/client generation passed after schema addition. PostgreSQL migration application and tenant FK/event deduplication remain unverified because PostgreSQL is unavailable.
- **PASSED:** API build, TypeScript and lint; web TypeScript, lint and tests (2); focused channel/role tests (20); Prettier checks. The “Pages directory cannot be found” diagnostic is an ESLint informational message; command exit status was 0.
