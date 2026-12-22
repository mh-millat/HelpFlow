# HelpFlow — Project Questions

Answers are reserved for the project owner in `ANSWER.md`. These questions cover unresolved decisions in the project blueprint and conflicts with the supplied master instructions. Requirements already clearly specified in `HelpFlow-README.md` are not repeated. No implementation has started.

## Phase 01 — Project Foundation

### Q-001 — Styling stack

- **Feature / phase:** Phase 01; web design system.
- **Existing requirement/implementation:** No application code exists. `HelpFlow-README.md` selects Tailwind CSS; the supplied master instructions require Tailwind CSS and Bootstrap.
- **Unclear:** Whether Bootstrap must be included alongside Tailwind.
- **Options:** (1) Tailwind only, per README. (2) Tailwind and Bootstrap, per master instructions.
- **Recommendation:** Option 1, matching the blueprint and avoiding overlapping styling systems; owner direction is needed to resolve the conflict.

### Q-002 — Foundation scope

- **Feature / phase:** Phase 01; repository, local environment, design system, and CI.
- **Existing requirement/implementation:** No app, package manifest, or Git metadata exists. README Milestone 1 lists npm workspaces, Next.js, NestJS, PostgreSQL/Prisma, Redis, Docker Compose, environment validation, health/readiness, API-connected web page, quality scripts, GitHub Actions, and setup docs. The master Phase 01 summary is less specific.
- **Unclear:** Whether Phase 01 approval covers all README Milestone 1 or a reduced subset.
- **Options:** (1) Treat complete README Milestone 1 as Phase 01. (2) Specify a narrower Phase 01 scope.
- **Recommendation:** Option 1, because it gives the foundation a concrete acceptance boundary.

## Phase 02 — Authentication and Organization

### Q-004 — Identity and email provider choices

- **Feature / phase:** Phase 02; account verification, password recovery, invitations, email.
- **Existing requirement/implementation:** README requires secure authentication, verification/recovery protections, sessions, and transactional email, but leaves the email provider open. No implementation exists.
- **Unclear:** Provider and sender domain, and whether provider choice is deferred until implementation.
- **Options:** (1) Defer provider selection; build an adapter and local development sink, select before real email. (2) Select provider and sender domain now.
- **Recommendation:** Option 1; this preserves flexibility without inventing credentials or prematurely choosing a vendor.

### Q-005 — Organization and invitation lifecycle

- **Feature / phase:** Phase 02; organizations, memberships, invitations, ownership.
- **Existing requirement/implementation:** README defines owner/admin/agent roles, invitations, tenant-scoped membership, and server-side authorization. It does not specify multi-workspace onboarding defaults, owner transfer/deletion, or invitation expiry/revocation policy.
- **Unclear:** Workspace creation after signup, multiple memberships, owner departure, and invitation lifetime/reuse.
- **Options:** (1) Creator becomes owner, users may join multiple orgs, invitations expire and are single-use, and ownership transfer is required before owner removal. (2) Specify different policies.
- **Recommendation:** Option 1, consistent with the role model and secure invitation handling; these rules affect schema and authorization.

### Q-006 — Initial platform administration

- **Feature / phase:** Phase 02 / 14; platform owner and optional support access.
- **Existing requirement/implementation:** README describes platform roles but not how the first platform owner is provisioned or support access granted.
- **Unclear:** Bootstrap and operational access procedure.
- **Options:** (1) Document a one-time administrative provisioning command; keep platform support disabled initially. (2) Define another controlled process.
- **Recommendation:** Option 1, minimizing public attack surface and avoiding a hard-coded identity.

## Phase 03 — Customer Management

### Q-007 — Customer identity and duplicate handling

- **Feature / phase:** Phase 03; profiles and history.
- **Existing requirement/implementation:** README requires customer profiles, search/filtering, and organization-scoped access. It does not settle identity matching across channels or customer merges.
- **Unclear:** Organization-scoped uniqueness and merge behavior, including anonymous-to-identified conversion.
- **Options:** (1) Keep identity org-scoped, permit shared contact data, defer merge UI, and record explicit conversion/link history. (2) Define global identity matching and merge rules now.
- **Recommendation:** Option 1; global matching risks cross-tenant linkage, and merge policy can follow the core flows.

## Phase 04 — Shared Inbox and Ticket Management

### Q-008 — Conversation and ticket relationship

- **Feature / phase:** Phase 04; inbox, conversations, tickets.
- **Existing requirement/implementation:** README models conversations and tickets separately and permits conversion, but does not define cardinality or standalone tickets.
- **Unclear:** Whether conversations may create multiple tickets, tickets combine conversations, or tickets always attach to one conversation.
- **Options:** (1) One ticket per source conversation initially, with standalone ticket creation; additional links require later design. (2) Define another relationship.
- **Recommendation:** Option 1, a simple auditable first-release relationship.

### Q-009 — Agent visibility and assignment

- **Feature / phase:** Phase 04; inbox and authorization.
- **Existing requirement/implementation:** README says agents manage assigned tickets and view permitted context, while also describing a shared inbox; unassigned/shared visibility is undefined.
- **Unclear:** Whether agents see all org items, team items, or assigned items, and who may reassign/close.
- **Options:** (1) Org-wide reads with action permissions. (2) Team/assignment-scoped reads. (3) Define custom permissions now.
- **Recommendation:** Option 2, least privilege aligned to assigned-agent scope; settle the fixed permission map during Phase 02 review.

### Q-010 — Ticket lifecycle and tags

- **Feature / phase:** Phase 04; states, priorities, tags.
- **Existing requirement/implementation:** README requires status, priority, tags, internal notes, and events, but not exact transitions or tag policy.
- **Unclear:** Initial statuses, reopen behavior, and tag creation/permissions.
- **Options:** (1) Open/pending/resolved with reopen, fixed priority levels, and org-managed tags. (2) Supply a different state/tag policy.
- **Recommendation:** Option 1, a bounded and testable initial workflow; review transitions before implementation.

## Phase 05 — Real-time Messaging and Live Chat

### Q-011 — Widget origins and anonymous sessions

- **Feature / phase:** Phase 05; public widget and abuse controls.
- **Existing requirement/implementation:** README requires scoped tokens, origin allowlists as defense in depth, abuse protection, limits, and versioning. Default origin policy and anonymous session continuity are not specified.
- **Unclear:** Origin policy and anonymous identity across browser/device changes.
- **Options:** (1) Require org domain allowlisting before production; use expiring anonymous sessions with configurable org linkage. (2) Permit any origin with stronger rate limits or define another policy.
- **Recommendation:** Option 1, giving workspace owners control while retaining other authorization controls.

### Q-012 — Chat attachment scope

- **Feature / phase:** Phase 05; message attachments.
- **Existing requirement/implementation:** README includes attachment models, S3-compatible storage, validation, and access controls, but not file types, sizes, malware scanning, or first-widget scope.
- **Unclear:** Minimum supported uploads and scanning policy.
- **Options:** (1) Defer uploads until limits/scanning are defined; launch text chat first. (2) Define allowed types, limits, and scanning/provider now.
- **Recommendation:** Option 1 unless attachments are required for launch; it reduces security and infrastructure uncertainty.

## Phase 06 — Knowledge Base

### Q-013 — Public help center behavior

- **Feature / phase:** Phase 06; published articles and self-service.
- **Existing requirement/implementation:** README supports public or org-only articles, published search, and public help center. URL/domain and branding behavior are unspecified.
- **Unclear:** Anonymous access defaults and custom domain/branding scope.
- **Options:** (1) Expose only explicitly published articles at HelpFlow-hosted org slugs; defer custom domains. (2) Require authentication or include custom domains initially.
- **Recommendation:** Option 1, matching the public article model with bounded routing scope.

## Phase 07 — AI Assistant and RAG

### Q-014 — AI provider and data processing

- **Feature / phase:** Phase 07; LLM, embeddings, RAG.
- **Existing requirement/implementation:** README requires adapters, tenant/visibility filters, citations, usage records, opt-in customer answers, and AI disable controls. Provider, model, region, retention terms, and budget are open.
- **Unclear:** Provider/model and customer content transfer/retention policy.
- **Options:** (1) Build adapter/evaluation seam first; select provider and approve processing/retention before live data. (2) Select provider/model/data policy now.
- **Recommendation:** Option 1, preserving flexibility and preventing unreviewed data transfer.

### Q-015 — AI launch gate

- **Feature / phase:** Phase 07; suggestions, citations, confidence, handoff.
- **Existing requirement/implementation:** README requires reviewable agent suggestions and handoff; customer-facing answers may be enabled. Advanced AI says auto-reply is off by default and gated, but no validated threshold is defined.
- **Unclear:** Whether customer-facing AI replies are in initial scope and what evidence permits them.
- **Options:** (1) Launch agent-assist only; keep customer generation disabled until evaluated and separately approved. (2) Include customer answers with an approved evaluation/threshold.
- **Recommendation:** Option 1; agent assist is the baseline and no validated threshold exists.

### Q-016 — AI data retention

- **Feature / phase:** Phase 07 / 14; AI records and privacy.
- **Existing requirement/implementation:** README leaves retention by data type to be defined. No jurisdiction or retention period is supplied.
- **Unclear:** Retention/deletion periods for messages, prompts, responses, embeddings, and audit/usage records.
- **Options:** (1) Avoid separate prompt/response retention; keep minimal metadata and configurable deletion pending policy review. (2) Set explicit periods for each data type now.
- **Recommendation:** Option 2 before live AI use; retention needs owner/legal context and cannot be inferred.

## Phase 08 — Automation and Workflow Builder

### Q-017 — Automation UI depth

- **Feature / phase:** Phase 08; rule engine versus visual builder.
- **Existing requirement/implementation:** README core requires a small explicit rule set and says drag-and-drop is not required for first release; advanced visual builder is separately approved. Master roadmap calls this phase “Automation and Workflow Builder.”
- **Unclear:** Whether Phase 08 requires visual authoring or a rule UI backed by the engine.
- **Options:** (1) Build bounded engine and straightforward rule UI; visual canvas is separately approved. (2) Include drag-and-drop builder.
- **Recommendation:** Option 1, matching first-release scope and avoiding a general-purpose workflow language.

## Phase 09 — Smart Routing and SLA

### Q-018 — Business hours policy

- **Feature / phase:** Phase 09; SLA deadlines and schedules.
- **Existing requirement/implementation:** README requires UTC timestamps and organization timezone handling, and leaves schedule/timezone as a decision; holidays are a later iteration.
- **Unclear:** Schedule granularity, holiday support, and timezone-change effect on deadlines.
- **Options:** (1) One org timezone and weekly schedule initially; defer holidays and document recalculation. (2) Include holidays and versioned schedules now.
- **Recommendation:** Option 1 for bounded implementation; audit changes and define deadline recalculation during design.

### Q-019 — Smart routing scope

- **Feature / phase:** Phase 09 versus README expansion Phase 13.
- **Existing requirement/implementation:** Master roadmap places routing in Phase 09; README core includes basic assignment, while capacity/skill routing appears as separately approved expansion.
- **Unclear:** Whether Phase 09 includes only basic assignment or capacity/skill/language routing too.
- **Options:** (1) Basic deterministic routing and SLA; advanced routing separately approved. (2) Include capacity/skill/language routing now.
- **Recommendation:** Option 1, aligned with the core rule model and bounded scope.

## Phase 10 — Team Collaboration and Notifications

### Q-020 — Notification preferences

- **Feature / phase:** Phase 10; in-app/email and browser push.
- **Existing requirement/implementation:** README specifies in-app/email, events, queueing/retries/deduplication; browser push is optional later. Per-user defaults and quiet hours are unspecified.
- **Unclear:** Initial settings and whether users can disable event/channel combinations.
- **Options:** (1) In-app defaults and configurable email preferences; defer push/quiet hours. (2) Define broader controls now.
- **Recommendation:** Option 1, covering specified channels without adding an unrequested push subsystem.

## Phase 11 — Analytics and Reporting

### Q-021 — Metric definitions and export scope

- **Feature / phase:** Phase 11; dashboards and reports.
- **Existing requirement/implementation:** README lists metrics and requires exact formulas, timezone rules, and server-side filters. Design image's KPI values are illustrative, not calculations or live data.
- **Unclear:** First response, resolution, reopen, workload formulas, report timezone, and initial export needs.
- **Options:** (1) Define metrics from persisted events, use org timezone for date buckets, defer exports. (2) Supply other formulas/timezone/export requirements.
- **Recommendation:** Option 1 as a reviewable baseline; definitions must be documented before charts.

## Phase 12 — SaaS Billing and Usage Management

### Q-022 — Billing provider and commercial terms

- **Feature / phase:** Phase 12; payments, plans, metering, invoices.
- **Existing requirement/implementation:** README leaves payment provider, prices, and quotas open; Free/Pro/Enterprise are possibilities only.
- **Unclear:** Launch country/entity, currency/tax, provider, prices, trial, billable units, and grace behavior.
- **Options:** (1) Build provider-neutral billing and internal usage accounting; defer live payment and plan promises. (2) Specify market and terms now.
- **Recommendation:** Option 1 until business details are confirmed; do not invent prices or limits.

## Phase 13 — Multi-channel Integrations

### Q-023 — Channel and provider rollout

- **Feature / phase:** Phase 13; email, WhatsApp, other providers.
- **Existing requirement/implementation:** README starts with website chat; additional channels require reliable official integrations, WhatsApp depends on provider approval/region. No provider or priority is selected.
- **Unclear:** First channel after chat and provider/market.
- **Options:** (1) Add one channel at a time after approval; defer WhatsApp until official access is confirmed. (2) Select providers/channels now.
- **Recommendation:** Option 1, matching provider availability conditions and scope control.

## Phase 14 — Advanced AI and Enterprise Features

### Q-024 — Enterprise feature list

- **Feature / phase:** Phase 14; SSO, MFA, custom roles, keys, webhooks, audit.
- **Existing requirement/implementation:** README treats these as advanced/post-core and requires separate security/privacy/provider review. Master Phase 14 combines advanced AI and enterprise.
- **Unclear:** Which features are in scope and supported identity/provider compatibility.
- **Options:** (1) Select features separately before implementation; retain fixed roles/core audit until then. (2) Approve a named feature list and providers now.
- **Recommendation:** Option 1, as these capabilities need separate review per README.

### Q-025 — Data lifecycle and legal market

- **Feature / phase:** Phase 14 / 15; privacy, export, deletion, production.
- **Existing requirement/implementation:** README says retention and legal requirements must be defined before production. No target jurisdiction or deletion policy exists.
- **Unclear:** Applicable markets, data requests, tenant deletion/backup expiry, audit retention, export policy.
- **Options:** (1) Set market and approve lifecycle policy before production; document technical defaults meanwhile. (2) Provide jurisdiction and policy now.
- **Recommendation:** Option 2 before production; these are owner/legal decisions.

## Phase 15 — Final Quality and Production Readiness

### Q-026 — Hosting and production services

- **Feature / phase:** Phase 15; web/API/worker, database, Redis, storage, email, observability.
- **Existing requirement/implementation:** README permits managed or container hosting and leaves hosting/S3-compatible storage open. No provider/account details exist.
- **Unclear:** Hosting region/providers, managed/container choice, domain/DNS, error tracking, operational ownership.
- **Options:** (1) Keep local Docker Compose reproducible; select production vendors during deployment planning. (2) Select cloud/provider/region now.
- **Recommendation:** Option 1 until constraints and credentials are known.

### Q-027 — Performance and availability targets

- **Feature / phase:** Phase 15; load tests and production readiness.
- **Existing requirement/implementation:** README requires measured metrics and says numeric targets follow baseline load tests and deployment selection. Workload and service objectives are absent.
- **Unclear:** Expected tenants, agents, traffic, availability, recovery objectives, and thresholds.
- **Options:** (1) Measure baseline first, then approve targets/workloads. (2) Set workload/objectives now.
- **Recommendation:** Option 1, following README's measurement-first guidance.

## Roadmap alignment

### Q-028 — README roadmap versus master phase breakdown

- **Feature / phase:** All phases; overall delivery sequence.
- **Existing requirement/implementation:** The README's core roadmap uses Phase 0 plus Phases 1–10 and combines customers/inbox/tickets, knowledge/AI, notifications/analytics, and deployment differently. The supplied master instructions require a distinct 15-phase sequence. No code exists.
- **Unclear:** Whether the 15-phase master roadmap is the sole task-tracking and approval structure, with README phases treated as requirement groupings, or whether the README roadmap should be revised to match before development.
- **Options:** (1) Keep the required 15-phase roadmap authoritative and map README requirements into it. (2) Revise README to the 15-phase mapping before implementation.
- **Recommendation:** Option 1 for tracking now, because the user explicitly requires this 15-phase checklist; update README only if the owner approves a documentation change.

### Q-003 — Phase 11–15 authority and optional expansions

- **Feature / phase:** Phases 11–15; analytics, billing, integrations, enterprise, production readiness.
- **Existing requirement/implementation:** Master roadmap assigns 11 analytics, 12 billing, 13 integrations, 14 advanced AI/enterprise, 15 production readiness. README's expanded long-term roadmap instead assigns 11 integrations, 12 advanced AI, 13 automation/routing, 14 enterprise, 15 customer experience/analytics and says expansions are optional/separately approved.
- **Unclear:** Which phase mapping governs and whether optional capabilities are approved.
- **Options:** (1) Preserve master roadmap; treat README expansions as separately approved optional work. (2) Revise phases 11–15 to README expansion mapping.
- **Recommendation:** Option 1, because the supplied roadmap is explicit and README says expansions are not automatically approved.

### Q-024 implementation details still requiring owner decisions

The Q-024 answer places the listed capabilities in project scope and requires per-capability review; it does not choose these implementation inputs. Record the following before enabling the affected features:

- **Custom roles:** which permission sets may be composed, who may create/assign them, and whether an organization may remove any fixed-role privileges. Preserve the six approved roles and deny-by-default behavior until these rules are approved.
- **SSO:** supported OIDC/SAML protocol/provider, organization domain proof, account-linking rules, and recovery/fallback policy. No provider integration is claimed.
- **Enforced MFA:** factor method, enrollment deadline, recovery codes/process, and lockout/session-revocation behavior. No factor is selected.
- **Custom domains/branding:** supported DNS proof, hosting ingress/certificate ownership and lifecycle, and public routing behavior. No custom host can be safely activated without deployment routing.
- **Advanced AI:** provider/data-processing approval, evaluation set and acceptance thresholds for each feature, and approved retention/budget. No external customer content may be sent and auto-reply remains disabled.
- **Co-browsing:** transport/provider, exact data captured, consent text/lifecycle, masking rules, access scope, retention and applicable privacy/legal approval. Do not enable capture before these are defined.
- **IP/session policies:** trusted proxy/deployment model, supported policy controls, and recovery behavior. Enforcement is unsafe to claim without deployment architecture.

### Q-025 implementation details still requiring owner decisions

Configurable retention is implemented without defaults. Before organization deletion is exposed, approve the confirmation/recovery model (immediate versus delayed deletion), treatment of shared user accounts, export-before-delete behavior, audit preservation, and backup expiry/restore handling. Backup expiry must be configured in the selected deployment/storage systems; the application cannot prove deletion from provider backups by itself.

## Addendum status — owner decisions approved

The owner approved the complete Consolidated Owner Decisions Addendum in `ANSWER.md`. That addendum resolves the owner-choice questions below; earlier exploratory option lists in this file remain historical and must not be treated as unanswered owner decisions. The approved implementation boundaries still apply:

- **Q-004:** defer sender/provider choice to deployment; do not assume credentials.
- **Q-012:** chat is text-only; attachments await a separately approved file, limit, access and scanning policy.
- **Q-014/Q-015/Q-016:** provider-independent AI and agent-assist work may proceed; customer auto-reply stays disabled; no real customer content goes to external AI before provider, processing, retention and budget approval; retention remains configurable without invented periods.
- **Q-021:** current documented analytics metric definitions are a candidate baseline; production authority awaits owner review.
- **Q-022:** no live billing provider or commercial terms are selected; keep billing disabled and provider-neutral.
- **Q-023:** one channel at a time; no WhatsApp until official regional access and sandbox are available.
- **Q-024a:** additive Owner-managed custom permission bundles; preserve six roles and Owner safeguards.
- **Q-024b:** provider-independent OIDC first where supported; provider/issuer and sandbox remain deployment/customer inputs.
- **Q-024c:** TOTP, recovery codes and Owner-configured enforcement; the Owner selects the enrollment deadline.
- **Q-024d:** complete branding/domain-management foundations; defer domain activation until DNS/ingress/certificates are selected.
- **Q-024e:** provider-independent, staff-reviewed AI foundations; no external customer content and no autonomous customer replies without their gates.
- **Q-024f:** implement consent/authorization/audit/privacy architecture where feasible; defer live co-browsing capture pending transport and privacy inputs.
- **Q-024g:** prepare configurable session/IP policy architecture; defer IP enforcement until trusted-proxy topology is known.
- **Q-025:** implement recoverable soft-deletion workflow, export gate, re-authentication and configurable grace period; no permanent purge or backup-expiry claim without legal/deployment policy.
- **Q-026:** retain the preferred portable deployment direction; concrete accounts, region, credentials and operations remain absent.
- **Q-027:** use a representative baseline first and propose targets only after measured evidence and owner review.

Remaining blockers are implementation and evidence gaps, or external deployment/provider inputs—not missing answers to these choices. Keep every task status and verification result in `TASK.md` accurate. Do not infer authorization for permanent deletion, external AI processing, live payments, additional channels, co-browsing capture, custom-host routing, or numeric performance claims.