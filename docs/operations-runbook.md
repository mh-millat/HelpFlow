# Operations runbook

This runbook describes application checks and response steps for a configured deployment. HelpFlow has not been deployed from this repository; service-specific dashboards, backup schedules, alert destinations, and owners must be filled in by the deployment team.

## Release checks

1. Confirm PostgreSQL, Redis, private object storage, and required credentials are available in the deployment environment.
2. Deploy the API and web application with the approved secret set. Never copy `.env.example` credentials into a shared environment.
3. Apply committed schema changes with `npm run db:migrate:deploy` from the API workspace or the root workspace script.
4. Check the API `/health` endpoint for process availability and `/ready` for PostgreSQL/Redis connectivity. Readiness does not verify object storage, malware scanning, external providers, or browser behavior.
5. Confirm the web login, organization selection, and a representative support workflow with an approved test account before announcing a release.

## Degraded service response

- **API unavailable:** check process health and sanitized application logs, then verify API environment variable names and database/Redis connectivity. Do not paste tokens, connection strings, customer text, or webhook payloads into tickets.
- **Database unavailable:** treat writes and queue-backed operations as unavailable. Restore database connectivity first; do not mark queued work complete manually. After recovery, inspect readiness and migration status before resuming traffic.
- **Redis unavailable:** readiness fails and throttling/queue/presence features may be degraded. Restore the configured Redis service and inspect queue health before retrying jobs.
- **Attachment uploads unavailable:** uploads fail closed unless private S3-compatible storage and the malware scanner are reachable. Keep uploads disabled while either dependency is unhealthy; do not bypass scanning.
- **Provider delivery failure:** inspect the relevant sanitized delivery state and bounded retry history. Production email, billing, and additional messaging providers require their approved configuration and must not be replaced with fake success responses.

## Schema and rollback

Migrations are forward-only in this repository. Before applying a production migration, the operator must verify the database backup and restore process using the hosting provider's procedures. If a release fails after a migration, roll back the application only when the prior version is compatible with the expanded schema; otherwise prepare and review a corrective forward migration. Do not edit an applied migration or claim recovery until a restore drill succeeds.

## Credentials and security incidents

Store secrets in the deployment platform's secret manager and use separate values per environment. On suspected disclosure, revoke or rotate the affected credential, invalidate impacted sessions or API keys where supported, preserve sanitized audit evidence, and follow the organization's incident process. Never put secret values in Git, logs, screenshots, issue trackers, or audit metadata.

## Queue and background work

The API process hosts bounded background scans and queue consumers for the implemented modules. Review each module's persisted status, attempt count, and sanitized error class before manual retry. Verify worker recovery and duplicate behavior in the target environment before increasing concurrency. Do not delete pending database records to clear a queue without an approved recovery plan.

## Backup and restore evidence

No backup schedule, retention period, recovery objective, or restore result is established by this repository. Record the provider, scope, encryption, retention, restore date, measured duration, and reviewer only after an actual approved drill.
