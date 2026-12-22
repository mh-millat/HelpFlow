# HelpFlow — Project Owner Answers

## Phase 01 — Project Foundation

### Q-001 — Styling stack

**Selected option: 2 — Tailwind CSS + Bootstrap**

Use both Tailwind CSS and Bootstrap. The README styling guidance must be aligned with this decision when documentation changes are authorized. Define clear responsibilities for each system, use shared design tokens/components, and prevent unnecessary CSS conflicts or duplicated styling.

The visual reference in `images/design.png` must be followed.

### Q-002 — Foundation scope

**Selected option: 1 — Complete README recommended first milestone**

Implement the complete README Milestone 1, including:

- npm workspaces monorepo
- Next.js web application
- NestJS API
- PostgreSQL and Prisma
- Redis
- Docker Compose
- Environment validation
- Health and readiness endpoints
- API-connected web page
- Quality scripts
- GitHub Actions
- Setup documentation

Complete integration and testing.

---

## Phase 02 — Authentication and Organization

### Q-004 — Identity and email provider choices

**Selected option: 1**

Build a provider-independent email adapter and local development email sink. Defer selecting the production provider and sender domain until deployment preparation.

### Q-005 — Organization and invitation lifecycle

**Selected option: 1**

- The user creating an organization becomes its Owner.
- Users may belong to multiple organizations.
- Invitations must expire and be single-use.
- Invitations can be revoked.
- Ownership must be transferred before removing an organization Owner.
- Enforce all membership and invitation permissions on the server.

### Q-006 — Initial platform administration

**Selected option: 1**

Use a documented, secure, one-time administrative provisioning command. Do not hardcode platform administrator credentials. Keep platform support access disabled initially.

---

## Phase 03 — Customer Management

### Q-007 — Customer identity and duplicate handling

**Selected option: 1**

Use organization-scoped customer identity. Allow shared contact details across different organizations without linking their records.

Defer customer merge UI. Record explicit anonymous-to-identified conversion and linking history.

---

## Phase 04 — Shared Inbox and Ticket Management

### Q-008 — Conversation and ticket relationship

**Selected option: 1**

Initially allow one ticket per source conversation and support standalone ticket creation. Design the data model so future conversation-ticket relationships can be extended safely.

### Q-009 — Agent visibility and assignment

**Selected option: 2**

Use team/assignment-scoped access for Agents. Supervisor is a distinct organization role with its own explicitly defined permission set and access scope.

Create and review the complete server-enforced permission matrix for Organization Owner, Organization Admin, Supervisor, Agent, Viewer, and Customer before Phase 02 implementation. Define read, create, update, assign, resolve, export, and administrative scopes for each role; do not infer Supervisor or Viewer access from another role. All reads and actions must enforce authorization and tenant isolation on the server.

### Q-010 — Ticket lifecycle and tags

**Selected option: 1**

Use:

- Open
- Pending
- Resolved

Allow reopening resolved tickets. Use fixed priority levels and organization-managed tags. Validate all status transitions on the backend.

---

## Phase 05 — Real-time Messaging and Live Chat

### Q-011 — Widget origins and anonymous sessions

**Selected option: 1**

Require organization domain allowlisting before production widget activation.

Use expiring anonymous sessions with configurable organization-level identity linking. Apply origin validation, scoped tokens, rate limits, and abuse protection.

### Q-012 — Chat attachment scope

**Selected option: 1**

Launch the first live chat version with text messaging. Defer attachment uploads until allowed file types, size limits, access controls, and malware-scanning requirements are approved.

---

## Phase 06 — Knowledge Base

### Q-013 — Public help center behavior

**Selected option: 1**

Only explicitly published articles may be publicly accessible. Use HelpFlow-hosted organization-specific URLs initially.

Defer custom domains. Enforce organization-level article visibility and authorization.

---

## Phase 07 — AI Assistant and RAG

### Q-014 — AI provider and data processing

**Selected option: 1**

Build provider-independent LLM and embedding adapters. Do not select a production provider or transfer real customer data until provider, processing, retention, and budget policies are approved.

### Q-015 — AI launch gate

**Selected option: 1**

Launch with agent-assist functionality only.

Customer-facing AI auto-replies must remain disabled until evaluation, confidence criteria, safety controls, and separate project-owner approval are completed.

### Q-016 — AI data retention

**Temporary decision — production approval required:**

Use minimal metadata retention and avoid storing unnecessary raw prompts and responses separately.

Implement configurable retention and deletion mechanisms. Do not use real customer data with external AI providers until retention periods, deletion requirements, and applicable privacy policies are approved. This temporary architecture decision does not approve any specific retention period or legal policy; obtain project-owner approval before production use.

---

## Phase 08 — Automation and Workflow Builder

### Q-017 — Automation UI depth

**Selected option: 1**

Build a reliable automation engine with a straightforward rule-management UI first, then implement the visual workflow builder within the complete project scope.

Include triggers, conditions, actions, validation, execution logs, and error handling. The drag-and-drop builder is in the overall project scope and must be mapped into the 15-phase plan; deliver it after the underlying engine is stable.

---

## Phase 09 — Smart Routing and SLA

### Q-018 — Business hours policy

**Selected option: 1**

Initially support one organization timezone and configurable weekly business-hour schedules.

Store timestamps in UTC and calculate SLA deadlines using the organization's timezone. Defer holiday calendars and advanced schedule versioning.

Document how schedule changes affect existing SLA deadlines.

### Q-019 — Smart routing scope

**Selected option: 1**

Implement basic deterministic assignment and SLA functionality first.

Capacity-aware, skill-based, and language-based routing remain in the overall project scope and must be delivered in the approved 15-phase sequence after the basic routing foundation.

---

## Phase 10 — Team Collaboration and Notifications

### Q-020 — Notification preferences

**Selected option: 1**

Implement in-app notifications and configurable email notification preferences.

Include reliable queue processing, retries, and duplicate prevention. Defer browser push notifications and quiet hours.

---

## Phase 11 — Analytics and Reporting

### Q-021 — Metric definitions and export scope

**Selected option: 1**

For every analytics metric, define and document its formula, event inputs, calculation logic, timezone/boundary rules, and inclusion/exclusion behavior. Add automated tests that verify the calculation against representative cases. Do not present a metric as complete until its definition and tests are in place.

Use the organization timezone for date-based reports. Implement accurate server-side filtering and authorization. Final metric definitions must be reviewed and approved before the corresponding production reporting is treated as authoritative.

Defer advanced report exports until separately approved.

Never use illustrative design values as real analytics data.

---

## Phase 12 — SaaS Billing and Usage Management

### Q-022 — Billing provider and commercial terms

**Selected option: 1**

Build provider-independent billing architecture and internal usage accounting.

Do not invent subscription prices, quotas, trials, taxes, or commercial terms. Defer live payment integration until the target market, currency, payment provider, and business terms are approved.

---

## Phase 13 — Multi-channel Integrations

### Q-023 — Channel and provider rollout

**Selected option: 1**

Add communication channels one at a time after approval.

Keep website chat as the initial channel. Defer WhatsApp until official provider access, availability, and integration requirements are confirmed.

---

## Phase 14 — Advanced AI and Enterprise Features

### Q-024 — Enterprise feature list

**Selected option: 1**

Include the README's listed enterprise capabilities in the overall project scope and map them into the 15-phase plan.

Before each capability is implemented, document its dependencies, provider requirements, security implications, and acceptance criteria. Keep legal, privacy, provider-access, and production decisions approval-gated; do not treat those gates as permission to omit the feature from the roadmap.

Maintain the approved core roles and security architecture.

---

### Q-025 — Data lifecycle and legal market

**Temporary decision — production approval required:**

Implement configurable retention, export, deletion, and backup-expiry capabilities where technically appropriate.

Do not assume a legal jurisdiction or retention period without confirmation. Before production, obtain project-owner approval for the target market, applicable privacy requirements, deletion policy, retention periods, and audit lifecycle. This answer authorizes configurable architecture only; it does not approve a specific legal policy, period, or production launch.

---

## Phase 15 — Final Quality and Production Readiness

### Q-026 — Hosting and production services

**Selected option: 1**

Keep local Docker Compose development reproducible.

Prepare a deployment architecture that can operate without purchasing a VPS or custom domain initially.

Preferred deployment direction:

- GitHub for source control.
- Vercel for the Next.js web application.
- Managed PostgreSQL.
- Managed Redis.
- Compatible managed hosting for NestJS API and background workers.
- Managed object storage.
- External providers for email and AI.

Do not assume Vercel Functions can directly host persistent WebSocket servers or BullMQ workers. Select compatible hosting and services during deployment planning.

Use the free-tier options where suitable, but document service limits, costs, and limitations. Do not purchase services or assume credentials are available.

### Q-027 — Performance and availability targets

**Selected option: 1**

Establish measurable baseline performance through testing before setting final numerical targets.

Record tested workload, response times, resource usage, and limitations. Propose realistic performance and availability targets for project-owner approval.

Do not make unsupported scalability or uptime claims.

---

## Roadmap Alignment

### Q-028 — README roadmap versus master phase breakdown

**Selected option: 1**

The explicitly approved 15-phase roadmap in the Master Instructions is authoritative for development, task tracking, and phase approval.

Map all applicable README requirements into those 15 phases. Do not silently change the roadmap.

### Q-003 — Phase 11–15 authority and optional expansions

**Selected option: 1**

Preserve the approved 15-phase roadmap.

The README's post-core expansion capabilities are part of the complete project scope and must be mapped into the 15 phases; they are not to be silently omitted. Preserve phase-by-phase implementation approval and all legal, privacy, external-provider, and production approval gates.

---

## Final Project Owner Instructions

1. Preserve all original README requirements.
2. Follow the approved 15-phase roadmap.
3. Develop Frontend and Backend together for every feature.
4. Maintain complete database, API, and UI integration.
5. Follow `images/design.png` consistently.
6. Maintain `QUESTION.md`, `ANSWER.md`, and `TASK.md`.
7. Never modify or delete existing project-owner answers.
8. Mark tasks completed only after actual implementation and successful verification.
9. Do not invent business, legal, payment, provider, or security decisions.
10. Do not start the next phase without explicit project-owner approval.
11. The goal is a complete professional, advanced AI-powered customer support SaaS across all 15 phases; do not omit a phase or approved feature. Include the README's post-core expansion capabilities in the overall project scope and map them to the authoritative 15 phases, subject to the provider, legal, privacy, and production approval gates recorded here.
12. For every phase, integrate frontend and backend with real database/API behavior, server-side role permissions and tenant isolation, responsive consistent UI, loading/empty/error/success states, security validation, automated tests, and technical documentation.
13. Do not present fake data or demo-only behavior as a real feature. Make repository documentation and the live demo understandable to recruiters and technical reviewers; report unverified behavior honestly.

**Important:** These answers resolve the current questions. They are not automatic authorization to start implementation. The project owner will separately review the answers and provide explicit implementation authorization.




# HelpFlow — Consolidated Owner Decisions Addendum

These decisions are approved for the remaining HelpFlow development scope.

Preserve all existing decisions in ANSWER.md. Append these decisions without deleting or rewriting previous answers.

The project must be completed as a professional, portfolio-ready, full-stack SaaS product. Do not reduce the approved README scope to an MVP.

## Q-004 — Production Email Provider
**Decision: A**

Keep the provider-independent email architecture. Complete the adapter, local development sink, delivery tracking, retry handling, and tests. Select a real provider and sender domain during deployment preparation.

## Q-012 — Chat Attachments
**Decision: B**

Implement secure chat attachments.

- Allow PDF, PNG, JPG, JPEG, WEBP, and TXT.
- Maximum 10 MB per file and 25 MB per message.
- Validate MIME type and file signature.
- Use private storage and authorized download access.
- Add a provider-independent malware-scanning adapter.
- Quarantine files until scanning succeeds.
- Reject uploads when scanning is unavailable or fails.
- Never expose unscanned files to customers or agents.

Keep the scanner provider configurable.

## Q-014 — AI Provider and Data Processing
**Decision: A**

Complete provider-independent AI and embedding integrations, RAG, evaluation scaffolding, usage tracking, and administration controls.

Do not send real customer data to external AI providers until provider, processing terms, region, permitted data categories, retention, and budget are separately approved.

## Q-015 — Customer-Facing AI Auto-Replies
**Decision: A**

Keep automatic customer-facing AI replies disabled.

Complete staff-facing AI assistance, suggestions, summaries, classification foundations, and human-review workflows. Do not activate autonomous replies.

## Q-016 — AI Retention
**Decision: A**

Keep retention configurable without inventing legal retention periods.

Implement deletion mechanisms and provider-independent lifecycle controls. External provider data processing must remain disabled for real customer data until the retention policy is approved.

## Q-021 — Analytics Metrics
**Decision: A**

Approve the documented baseline metric definitions and formulas, including their documented limitations.

Keep limitations visible in documentation and tests. Do not claim unsupported analytics accuracy.

## Q-022 — Billing Provider and Commercial Terms
**Decision: A**

Complete provider-independent SaaS billing foundations, subscription management, usage accounting, plan structures, entitlement architecture, and administrative interfaces.

Do not invent prices, currencies, quotas, trials, taxes, or commercial terms. Defer real payment-provider integration until business terms are approved.

## Q-023 — Additional Channels
**Decision: A**

Website chat is the initial channel.

Complete the channel architecture and integration framework. Keep provider adapters configurable. Add additional providers when official access, credentials, regional availability, and sandbox testing are available.

## Q-024a — Custom Roles
**Decision: A**

Implement Owner-managed additive custom permission bundles.

- Never allow custom roles to remove mandatory Owner safeguards.
- Deny permissions by default.
- Preserve the six existing built-in roles.
- Add permission validation, audit logging, and authorization tests.

## Q-024b — SSO
**Decision: A**

Build a provider-independent OIDC integration architecture.

Require verified organization domains, secure account linking, tenant validation, callback validation, and safe recovery.

Do not bind the project to a specific commercial provider until deployment/customer requirements are known.

## Q-024c — MFA
**Decision: A**

Implement TOTP-based MFA with one-time recovery codes.

- Organization Owners can enforce MFA.
- Provide a configurable enrollment period.
- Securely encrypt MFA secrets.
- Prevent replay and brute-force attempts.
- Support recovery and session revocation.
- Add comprehensive security tests.

## Q-024d — Custom Domains and Branding
**Decision: A**

Complete organization branding and domain-management foundations, but keep custom-domain activation deferred until hosting, DNS, ingress, and certificate architecture are selected.

Never compromise tenant isolation through host-header routing.

## Q-024e — Advanced AI
**Decision: A**

Implement provider-independent foundations and staff-reviewed workflows for:

- Sentiment and intent analysis
- Ticket classification
- Translation
- Knowledge-gap detection
- Article drafting
- Similar-ticket suggestions
- AI-assisted report insights

Keep external processing of real customer data disabled pending Q-014 and Q-016 approval. Require human review. Keep customer auto-replies disabled.

## Q-024f — Co-browsing
**Decision: A**

Implement the consent, authorization, audit, and privacy architecture where feasible, but defer live session capture and activation until transport, consent, masking, retention, and privacy requirements are approved.

Never capture passwords, payment credentials, or other sensitive secrets.

## Q-024g — Integration and IP/Session Policies
**Decision: A**

Complete integration administration and existing session-management foundations.

Defer IP enforcement until the trusted-proxy and hosting architecture is established. Prepare configurable policy architecture and tests without trusting unverified client IP headers.

## Q-025 — Data Lifecycle and Organization Deletion
**Decision: B**

Complete configurable data lifecycle architecture.

Implement a safe organization deletion workflow with:

- Explicit Owner authorization and confirmation
- Re-authentication for destructive operations
- Export-before-deletion support
- Soft deletion and recoverable deletion states
- Configurable grace-period support without inventing a legal period
- Tenant-scoped deletion jobs
- Audit events
- Idempotent deletion processing
- Clear deletion status and failure recovery

Do not permanently delete data or claim provider-backup expiry until applicable retention policy and provider backup lifecycle are configured and verified.

Do not invent jurisdiction-specific legal retention periods.

## Q-026 — Hosting
**Decision: A**

Retain the approved deployment direction:

- GitHub for source control and CI/CD
- Vercel for the web frontend
- Managed PostgreSQL
- Managed Redis
- Compatible persistent hosting for NestJS API and background workers
- Managed object storage
- External email and AI providers when approved

Do not require purchasing a VPS or custom domain at the initial development stage.

Keep deployment configuration portable and document exact service requirements. Do not run persistent workers or BullMQ processing in unsuitable serverless environments.

## Q-027 — Performance Targets
**Decision: A**

Create a representative workload and run repeatable baseline performance tests.

Measure API latency, frontend performance, database behavior, queue throughput, concurrent users, and resource consumption.

Document actual results and limitations. Propose numerical production targets only after measurement and review. Never invent scalability or uptime claims.

---

## Global Completion Requirements

1. Complete all 15 phases and every approved README requirement.
2. Do not skip features merely because external providers are unavailable; implement provider-independent foundations and clearly document activation requirements.
3. Maintain strict multi-tenant isolation and the six-role permission model.
4. Maintain professional responsive UI consistent with `images/design.png`.
5. Implement real backend/frontend integrations; no fake buttons, mock-only pages, or placeholder functionality presented as complete.
6. Add automated unit, integration, authorization, security, and end-to-end tests wherever feasible.
7. Verify database migrations, background workers, real-time functionality, file handling, and deployment behavior where services are available.
8. Keep TASK.md and docs/CONTINUATION.md accurate.
9. Preserve QUESTION.md and all existing ANSWER.md decisions.
10. Do not claim production-ready status without actual deployment and operational verification.

The goal is a complete, professionally engineered SaaS suitable for GitHub, a live portfolio demonstration, technical interviews, and a professional resume.
## Consolidated Owner Decisions Addendum

The following are the remaining owner decisions or explicit approval gates that block parts of the approved scope or production use. Existing answers remain in force.

## Q-004 — Production email provider and sender domain

1. **Feature affected:** Account verification, password resets, invitations, notification email, and Phase 13 email integration.
2. **Already implemented:** Provider-independent email adapter and development sink; email delivery and notification foundations.
3. **Still missing:** Production provider, sender domain, credentials, and provider-specific delivery/retry verification. The existing answer explicitly deferred these until deployment preparation.
4. **Options:**
   - A. Confirm the existing deferral; choose provider and sender domain during deployment preparation.
   - B. Select the provider, sender domain, and operating region now.
5. **Recommendation:** A. It preserves the approved provider-neutral design and avoids selecting a vendor before deployment constraints are known.
6. **Blocked tasks:** Production email delivery, provider-backed notifications, email channel ingestion/delivery, and associated integration tests.

## Q-012 — Chat attachment policy

1. **Feature affected:** File attachments in live chat and messages.
2. **Already implemented:** Some other product areas have file/storage foundations, but chat attachment upload is intentionally deferred. The README requires validation, access controls, and malware scanning.
3. **Still missing:** Allowed file types, per-file and total size limits, malware scanning approach/provider, and failure/quarantine behavior.
4. **Options:**
   - A. Keep the approved text-only launch; approve attachment policy later.
   - B. Approve allowed types, size limits, scanning service, and quarantine/rejection behavior now.
5. **Recommendation:** A until the file and scanning policy is explicit. If attachments are required for launch, choose B and specify each item.
6. **Blocked tasks:** Phase 05 attachment upload, scanning, storage integration, attachment access UI, and security acceptance.

## Q-014 — AI provider and data processing

1. **Feature affected:** Provider-backed LLM and embedding calls, RAG over customer data, and advanced AI.
2. **Already implemented:** Provider-independent adapters, tenant-filtered retrieval, citations, usage metadata, and server-side approval checks. No production provider is configured.
3. **Still missing:** Provider/model, processing terms, data residency/region, permitted data categories, retention/deletion terms, and budget approval.
4. **Options:**
   - A. Continue provider-independent development; prohibit real customer data from external AI until these items are approved.
   - B. Select provider/models and approve processing, region, retention, data categories, and budget.
5. **Recommendation:** A until privacy and provider review is complete.
6. **Blocked tasks:** Real-provider integration and verification, provider-backed answers, advanced AI on customer data, and production AI use.

## Q-015 — Customer-facing AI auto-replies

1. **Feature affected:** Automated replies to customers.
2. **Already implemented:** Agent-assist foundations. The answer explicitly keeps customer auto-replies disabled.
3. **Still missing:** Evaluation dataset, minimum confidence/quality criteria, allowed topics, safety and human-handoff conditions, monitoring, and separate owner approval.
4. **Options:**
   - A. Keep agent-assist only; auto-replies remain disabled.
   - B. Approve an evaluation and launch policy, then separately approve activation after results meet it.
5. **Recommendation:** A until evaluation evidence exists. B should be considered only after provider/data-processing approvals under Q-014 and retention approval under Q-016.
6. **Blocked tasks:** Auto-reply implementation and activation. Agent-assist development can proceed subject to Q-014/Q-016 data restrictions.

## Q-016 — AI retention and deletion periods

1. **Feature affected:** AI sessions, messages, prompts/responses, embeddings, usage records, and provider-held data.
2. **Already implemented:** Configurable AI-session retention and deletion mechanisms, with no default period. The answer prohibits real customer data going to external providers before policy approval.
3. **Still missing:** Approved periods and deletion semantics for each data category, including provider-side deletion and backup treatment.
4. **Options:**
   - A. Keep configurable mechanisms with no selected period; do not use real customer data with external providers.
   - B. Specify periods and deletion rules per data category and approve the applicable privacy policy.
5. **Recommendation:** A for development; B is required before production AI processing.
6. **Blocked tasks:** Provider-backed AI with real customer data and production retention/deletion claims.

## Q-021 — Final analytics metric approval

1. **Feature affected:** Production reporting and whether metrics are treated as authoritative.
2. **Already implemented:** Documented metric formulas, event inputs, date boundaries, timezone handling, filters, and tests. The current definitions have known limits, including resolution-cycle history after reopen.
3. **Still missing:** Owner review and approval of each production metric definition and its limitations.
4. **Options:**
   - A. Approve the documented baseline definitions, with their stated limitations.
   - B. Provide revised definitions for any metric whose formula or inclusion rules should differ.
5. **Recommendation:** A for the current baseline if it matches the intended business meaning; keep results labeled non-authoritative until approval.
6. **Blocked tasks:** Treating dashboard/report metrics as authoritative production reporting. The existing baseline implementation and tests are not blocked.

## Q-022 — Billing provider and commercial terms

1. **Feature affected:** Checkout, payment processing, invoices, subscriptions, entitlement enforcement, and recovery.
2. **Already implemented:** Provider-neutral subscription/usage schema and real-record UI. No prices, quotas, trials, currency, or provider are invented.
3. **Still missing:** Target market/entity, currency/tax treatment, payment provider, prices, billable units, plan entitlements/quotas, trial policy, grace period, and failed-payment behavior.
4. **Options:**
   - A. Keep provider-neutral billing and internal usage accounting; defer payment integration and enforcement.
   - B. Specify the market and commercial terms, then select a provider and define lifecycle behavior.
5. **Recommendation:** A until business and market terms are approved.
6. **Blocked tasks:** Provider adapter/webhooks, checkout, invoice/payment history, enforced plan entitlements, and provider sandbox tests.

## Q-023 — First additional channel and provider access

1. **Feature affected:** Phase 13 email/WhatsApp/other channels and unified inbox delivery.
2. **Already implemented:** Tenant-scoped channel inventory and provider-event foundations. No active external channel adapter is claimed. Website chat’s real-time transport is also still blocked by the Socket.IO dependency issue documented in `TASK.md`.
3. **Still missing:** Which channel/provider to implement next, provider credentials/access, region, official webhook/API requirements, and sandbox access.
4. **Options:**
   - A. Keep website chat as the initial channel; select each additional provider only when access and requirements are confirmed.
   - B. Select the first additional channel/provider and confirm region, credentials/access, and sandbox.
5. **Recommendation:** A as the general rollout policy. If choosing a provider now, defer WhatsApp until official access and regional availability are confirmed, as the existing answer requires.
6. **Blocked tasks:** Provider message ingestion, signature verification, retries/deduplication, delivery diagnostics, and end-to-end provider/inbox tests. WhatsApp integration remains specifically blocked by official access and regional confirmation.

## Q-024 — Enterprise and advanced AI implementation details

The answer puts the README’s enterprise capabilities in scope and requires per-capability review. It does **not** select the implementation inputs below.

### Q-024a — Custom-role permission model

1. **Feature affected:** Custom organization roles and fine-grained permissions.
2. **Already implemented:** The six approved roles and centralized permission checks. Custom roles are not implemented.
3. **Still missing:** Whether custom roles are permission bundles, who can create/assign them, and which Owner/Admin safeguards cannot be removed.
4. **Options:**
   - A. Allow Owner-managed additive permission bundles; preserve mandatory Owner controls and deny by default.
   - B. Define a different role model and explicit permission/delegation rules.
5. **Recommendation:** A, because it extends the fixed six-role model while retaining its safeguards.
6. **Blocked tasks:** Custom-role schema/API/UI, permission evaluation, role migration, and custom-grant authorization tests.

### Q-024b — SSO provider and recovery

1. **Feature affected:** Enterprise single sign-on.
2. **Already implemented:** Existing account/session authentication. SSO is not implemented.
3. **Still missing:** Protocol/provider, issuer and region, organization-domain verification, account-linking rules, callback/tenant configuration, and recovery/fallback policy.
4. **Options:**
   - A. Choose one supported OIDC provider first; require verified organization domains and define safe account recovery.
   - B. Choose SAML, or approve support for both protocols, and define equivalent issuer, linking, and recovery rules.
5. **Recommendation:** A if the selected enterprise provider supports OIDC; it gives a narrower integration and test surface. Final selection must follow the expected customer/provider requirements.
6. **Blocked tasks:** SSO configuration, callback and session flows, account linking, tenant verification, recovery, and provider-sandbox tests.

### Q-024c — Enforced MFA policy

1. **Feature affected:** Required MFA for organization members.
2. **Already implemented:** Password/session authentication; enforced MFA is not implemented.
3. **Still missing:** Factor type, who can require it, enrollment deadline, recovery codes/process, lockout behavior, and session revocation rules.
4. **Options:**
   - A. Use TOTP with one-time recovery codes; let Owners enforce it for the organization and define a migration/enrollment period.
   - B. Select another factor/provider and specify equivalent recovery and lockout rules.
5. **Recommendation:** A if a provider-independent factor is acceptable; require secure secret storage, rate limits, replay prevention, and session revocation.
6. **Blocked tasks:** MFA enrollment/challenge flows, enforcement policy, recovery, and brute-force/replay tests.

### Q-024d — Custom domains and branding

1. **Feature affected:** Branded organization help-center and widget domains.
2. **Already implemented:** HelpFlow-hosted organization slugs and basic organization branding data. Custom-domain verification/routing is not implemented.
3. **Still missing:** Domain proof method, DNS records, ingress/hosting route, certificate ownership/lifecycle, supported branding fields, and host-header isolation rules.
4. **Options:**
   - A. Keep HelpFlow-hosted URLs until deployment routing and DNS verification are selected.
   - B. Approve a DNS verification method and deployment ingress/certificate design, then define branding fields.
5. **Recommendation:** A until deployment routing is known; activating custom hosts without that architecture risks tenant-host confusion.
6. **Blocked tasks:** Domain verification, custom host routing, certificate lifecycle, tenant isolation tests, and custom-domain admin UI.

### Q-024e — Advanced AI scope and acceptance

1. **Feature affected:** Sentiment/intent/classification, translation, knowledge-gap detection, article drafting, similar-ticket suggestions, report insights, and related AI assistance.
2. **Already implemented:** Provider-independent agent-assist/RAG foundation and organization controls. The listed advanced features are not implemented; auto-reply is separately gated by Q-015.
3. **Still missing:** Per-feature provider/data approval, evaluation dataset, acceptance thresholds, human-review behavior, and cost/retention limits.
4. **Options:**
   - A. Implement only provider-independent interfaces and local/non-sensitive evaluation scaffolding; keep customer-data processing off.
   - B. Approve provider/processing under Q-014, retention under Q-016, and a feature-by-feature evaluation/acceptance plan.
5. **Recommendation:** A until provider and privacy approvals exist; require human review for generated classifications/drafts and keep auto-reply disabled.
6. **Blocked tasks:** Provider-backed advanced AI, evaluation against real customer data, and production activation of those features.

### Q-024f — Consent-based co-browsing

1. **Feature affected:** Agent-guided customer browser sessions.
2. **Already implemented:** No co-browsing transport or capture is implemented.
3. **Still missing:** Transport/provider, captured data, consent UX and withdrawal, masking/redaction, access scope, retention, and target-market privacy/legal review.
4. **Options:**
   - A. Defer capture and activation until consent/privacy scope and transport are approved.
   - B. Select a transport and approve the capture/redaction/consent/retention specification before implementation.
5. **Recommendation:** A for production; if proceeding with development, approve a minimal data-capture design first and prohibit credential/payment capture.
6. **Blocked tasks:** Session transport, consent and stop controls, redaction, authorization, audit events, retention, and privacy/security acceptance.

### Q-024g — Integration management and IP/session policies

1. **Feature affected:** Organization integration controls, IP restrictions, and session policies.
2. **Already implemented:** Basic channel inventory, API-key/webhook management, and ordinary session controls. IP restrictions and enterprise session policies are not implemented.
3. **Still missing:** Which integration controls are required, trusted-proxy/deployment model, policy controls (for example allowlisted IPs or session lifetime), and recovery behavior.
4. **Options:**
   - A. Defer IP/session enforcement until deployment topology and trusted proxy behavior are known; retain existing session controls.
   - B. Specify supported controls and deployment/proxy trust rules now.
5. **Recommendation:** A until hosting is chosen under Q-026; IP policy enforcement depends on accurately identifying client IPs.
6. **Blocked tasks:** IP/session policy UI and enforcement, integration-management expansion, and deployment-specific security tests.

The API-key, signed-webhook, audit-search, and CSV-export capabilities are substantially implemented. Remaining work there is chiefly database/multi-worker/live-receiver verification and deployment configuration, rather than a missing product choice.

## Q-025 — Legal market and data lifecycle

1. **Feature affected:** Organization deletion, data-subject export/deletion, retention periods, audit lifecycle, and backup expiry.
2. **Already implemented:** Configurable tenant-scoped retention for AI sessions, resolved tickets, and audit events with no default periods; audit search and bounded CSV export. Organization deletion and managed-backup expiry are not implemented.
3. **Still missing:** Target jurisdiction/markets, applicable privacy requirements, periods by data type, deletion timing/recovery model, treatment of shared user accounts, export-before-delete policy, audit preservation, and backup expiry/restore policy.
4. **Options:**
   - A. Approve jurisdiction and a lifecycle policy covering those items now.
   - B. Keep configurable architecture with unset periods; defer organization deletion and production use until policy and backup behavior are approved.
5. **Recommendation:** B for development, as authorized by the current answer; A is required before production or destructive deletion workflows. Application-level deletion alone cannot establish expiry from provider backups.
6. **Blocked tasks:** Organization deletion workflow, final retention configuration, backup expiry evidence, restore/deletion acceptance, and production data-processing approval.

## Q-026 — Hosting and production services

1. **Feature affected:** Deployment of web, API, workers, PostgreSQL, Redis, storage, email, AI, observability, and operational recovery.
2. **Already implemented:** Local Compose configuration and a deployment direction in `ANSWER.md`: GitHub, Vercel web, managed PostgreSQL/Redis, compatible API/worker hosting, managed storage, external email/AI. No deployment is configured.
3. **Still missing:** Exact providers/services, region, accounts, domain/DNS, service limits/cost tolerance, secrets/ownership, observability provider, and operational owner. The current environment lacks PostgreSQL/Redis and Docker availability for integration.
4. **Options:**
   - A. Retain the preferred architecture; choose exact providers/regions and accounts during deployment preparation.
   - B. Select providers/regions and operational ownership now.
   - C. Specify a different managed/container architecture and its constraints.
5. **Recommendation:** A, matching the existing answer and avoiding premature purchasing. Choose a deployment that can run persistent NestJS workers and Redis queues; do not place BullMQ workers or persistent sockets in unsuitable serverless functions.
6. **Blocked tasks:** Production deployment, migrations/rollback, provider integration tests, backup/restore, worker alarms, service health, and deployment-specific backup expiry.

## Q-027 — Workload and performance targets

1. **Feature affected:** Load/performance testing, availability objectives, recovery objectives, and production readiness claims.
2. **Already implemented:** No measured baseline or approved target is recorded. Existing docs explicitly avoid scalability/uptime claims.
3. **Still missing:** Representative tenant/user/traffic workload, request mix, data volumes, test environment, resource limits, availability objective, and recovery-time/point objectives.
4. **Options:**
   - A. Approve a representative workload for baseline tests, then review measured results and proposed targets.
   - B. Set workload and initial numerical targets now.
5. **Recommendation:** A, as the existing answer specifies measurement before numeric targets.
6. **Blocked tasks:** Meaningful load tests, target proposals, capacity claims, and production performance/availability readiness.

## Existing answers that resolve the original questions

Q-001–Q-002, Q-005–Q-011, Q-013, Q-017–Q-020, Q-028, and Q-003 have recorded choices in `ANSWER.md`; I have not treated them as unanswered owner questions. Q-011’s domain-allowlist requirement remains an implementation/production gate, and Q-017/Q-019 expansions remain in scope per the answers.

Separately, some verification is blocked by environment or external access rather than a missing owner decision: PostgreSQL/Redis are unavailable, Socket.IO dependencies could not be installed in the recorded environment, provider credentials/sandboxes are absent, and browser/E2E checks are unverified. These affect completion evidence but do not themselves call for a new product decision.
## Q-001 follow-up - Tailwind-only web styling (2026-12-22)

The project owner's later UI redesign instruction supersedes the original Tailwind CSS plus Bootstrap selection for the web application and directs Tailwind CSS 4 as the only CSS framework. The original Q-001 answer above is retained as decision history. The web workspace has removed Bootstrap and Sass; this follow-up governs the redesigned UI.