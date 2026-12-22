# Phase 12 — SaaS Billing and Usage Management

## Provider-independent foundation

The schema includes a disabled-by-default plan catalog, one subscription record per organization, organization-scoped idempotent usage records, provider event identity/digest records, and billing history metadata. Unique keys prevent duplicate usage events (`organizationId + metric + eventKey`) and duplicate provider event IDs. The subscription/usage summary API verifies organization membership and is limited to Owner/Admin. The `/billing` page displays only real records returned by the API.

No price, quota, currency, trial promise, grace period, or payment provider has been selected. Plans default disabled and subscriptions default `UNCONFIGURED`. Provider references are metadata only; no provider secrets are stored or exposed. The API explicitly reports billing provider and commercial terms as unconfigured.

## Deferred integration and verification

- Live checkout, invoice retrieval, payment capture, webhook signature verification, and provider sandbox tests require provider and commercial approval under Q-022. They are not implemented or claimed.
- The current usage summary aggregates idempotent events from the last 30 elapsed days; no entitlement is inferred from that display. Event producers and enforceable limits need approved metrics and terms.
- Prisma schema validation/client generation, API typecheck, focused billing/role tests, and API lint passed in this environment. PostgreSQL migration application and event uniqueness constraints are not verified because PostgreSQL is unavailable. API production build after the billing additions remains to be run.
