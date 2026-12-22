# HelpFlow

## AI-Powered, Multi-Tenant Customer Support SaaS

> **Project status:** Planning\
> **Project level:** Advanced\
> **Primary portfolio target:** Full-stack Developer\
> **Architecture direction:** Modular Monolith + Monorepo\
> **Initial delivery strategy:** Build one complete feature slice at a
> time (backend → frontend → integration → tests).

------------------------------------------------------------------------

## 1. Product Vision

HelpFlow is a customer-support platform for businesses that need to
manage customer conversations, support tickets, teams, knowledge
articles, automation, and service performance from one workspace.

A company signs up, creates an organization workspace, invites support
agents, adds a website chat widget, and handles customer conversations
through a shared inbox. Agents can convert conversations into tickets,
use knowledge-base content to answer questions, and receive AI-generated
suggestions. Organization owners can configure business rules, monitor
service-level targets, and review analytics.

HelpFlow is intended to be a realistic SaaS product rather than a
collection of disconnected CRUD screens. Its portfolio value should come
from correct data modelling, tenant isolation, authorization, real-time
communication, background processing, testing, deployment, and clear
engineering documentation.

### Product goals

1.  Provide isolated workspaces for multiple organizations.
2.  Support secure user authentication and organization-level
    permissions.
3.  Let support teams manage customers, conversations, and tickets.
4.  Provide real-time messaging with reliable message persistence.
5.  Use a knowledge base to ground AI-assisted answers.
6.  Automate repetitive support operations and SLA escalation.
7.  Offer useful analytics and subscription/usage controls.
8.  Be observable, testable, maintainable, and deployable.

### Non-goals for the first release

-   Replacing a full CRM or ERP.
-   Building a general-purpose workflow programming language.
-   Training a foundation AI model.
-   Starting with microservices or Kubernetes.
-   Supporting every possible third-party integration.
-   Claiming enterprise-grade compliance before the relevant controls
    and audits exist.

------------------------------------------------------------------------

## 2. Users, Roles, and Permissions

HelpFlow has platform-level users and organization-level users. A
person's role in one organization must not automatically grant the same
role in another organization.

### Platform roles

  -----------------------------------------------------------------------
  Role                    Scope                   Responsibilities
  ----------------------- ----------------------- -----------------------
  Platform Owner          Entire HelpFlow         Manage platform
                          platform                settings,
                                                  organizations, plans,
                                                  and platform-level
                                                  operations

  Platform Support        Limited platform scope  Investigate support
  (optional)                                      issues using explicitly
                                                  granted permissions
  -----------------------------------------------------------------------

### Organization roles

  -----------------------------------------------------------------------
  Role                    Scope                   Responsibilities
  ----------------------- ----------------------- -----------------------
  Organization Owner      One organization        Own workspace, billing,
                                                  members, settings, and
                                                  all organization
                                                  resources

  Organization Admin      One organization        Manage members, inbox
                                                  configuration,
                                                  knowledge base, and
                                                  operational settings

  Supervisor              Explicitly assigned     Supervise permitted
                          teams or organization   teams, review workload,
                                                  reassign/escalate work,
                                                  and access operational
                                                  data allowed by the
                                                  permission matrix

  Agent                   Assigned team and/or    Reply to conversations,
                          resources               manage permitted
                                                  tickets, and view
                                                  authorized customer
                                                  context

  Viewer                  Explicitly assigned     Read-only access to
                          organization scope      permitted organization
                                                  resources; cannot
                                                  modify support data

  Customer                Customer-facing scope   Start a conversation,
                                                  send messages, and view
                                                  their own permitted
                                                  support history
  -----------------------------------------------------------------------

### Authorization rules

-   Every organization-owned request must resolve an authenticated user
    and an authorized organization membership.
-   A user must not gain access by guessing an organization,
    conversation, customer, ticket, or file ID.
-   Role checks must be performed on the server, not only by hiding
    frontend controls.
-   Resource ownership and membership checks must be applied to reads,
    writes, exports, WebSocket subscriptions, and background jobs.
-   Platform Owner privileges must be separate from organization roles.
-   Sensitive actions should create audit events.
-   Permission checks should be centralized and covered by tests.

The initial role model uses the six organization roles above with a
server-enforced permission matrix. The matrix must define read, create,
update, assign, resolve, export, and administrative scopes for each
role. Supervisor and Viewer are distinct roles; their permissions must
not be inferred from another role. A fully customizable role/permission
editor remains an advanced capability after the fixed role model is
stable.

------------------------------------------------------------------------

## 3. Recommended Technology Stack

The following stack is the proposed baseline. Versions should be
selected as mutually compatible, stable releases when implementation
begins and recorded in the lockfile.

  -----------------------------------------------------------------------
  Layer                   Technology              Purpose
  ----------------------- ----------------------- -----------------------
  Web application         Next.js App Router +    Dashboard, customer
                          React + TypeScript      portal, public pages

  Styling                 Tailwind CSS +         Responsive UI and
                          Bootstrap               design system

  Backend API             NestJS + TypeScript     Modular REST API and
                                                  WebSocket gateway

  Primary database        PostgreSQL              Relational application
                                                  data and transactions

  ORM                     Prisma                  Schema, migrations, and
                                                  typed database access

  Vector search           pgvector                Embedding storage and
                                                  similarity search

  Cache / ephemeral state Redis                   Caching, presence,
                                                  throttling support,
                                                  coordination

  Background jobs         BullMQ                  Email, indexing,
                                                  automation, SLA checks,
                                                  reports

  Real-time               Socket.IO               Live conversations and
                                                  relevant presence
                                                  events

  Validation              DTO validation in       Validate untrusted
                          NestJS; shared schemas  input
                          where appropriate       

  Unit / integration      Jest or Vitest,         Business logic and API
  tests                   selected consistently   tests

  Browser E2E             Playwright              Critical user journeys

  Containers              Docker + Docker Compose Reproducible local
                                                  environment

  CI                      GitHub Actions          Lint, typecheck, tests,
                                                  build

  Observability           Structured logs + error Diagnose production
                          tracking + metrics      behavior

  File storage            S3-compatible object    Attachments and
                          storage                 knowledge-base source
                                                  files

  Email                   Transactional email     Invitations,
                          provider                notifications, and
                                                  account flows

  AI provider             Provider-agnostic LLM   RAG and response
                          and embedding adapter   assistance

  Payments                Provider adapter;       Subscription billing
                          choose a provider based 
                          on launch market        
  -----------------------------------------------------------------------

Use Tailwind CSS and Bootstrap together through a documented component
and styling boundary. Tailwind utility classes and Bootstrap components
must share approved design tokens and must not introduce conflicting
resets, duplicated component styles, or inconsistent responsive rules.

### Why PostgreSQL

HelpFlow contains related entities such as organizations, memberships,
customers, conversations, messages, tickets, subscriptions, and audit
records. PostgreSQL provides relational constraints, transactions,
indexes, and mature reporting capabilities. pgvector can support an
initial retrieval-augmented generation (RAG) implementation without
introducing a separate vector database.

### Why NestJS

NestJS provides modules, dependency injection, guards, pipes,
interceptors, and a consistent structure for a growing TypeScript
backend. It complements a Next.js frontend while keeping API
responsibilities separate.

### Why a modular monolith first

A modular monolith keeps deployment and local development manageable
while enforcing clear module boundaries. Modules can be extracted into
separate services later if measured scale or team ownership justifies
the operational cost.

------------------------------------------------------------------------

## 4. High-Level System Architecture

``` text
                         ┌──────────────────────────┐
                         │       Web Clients        │
                         │                          │
                         │ Next.js Dashboard        │
                         │ Customer Portal          │
                         │ Embedded Chat Widget     │
                         └────────────┬─────────────┘
                                      │ HTTPS
                                      ▼
                         ┌──────────────────────────┐
                         │       NestJS API         │
                         │                          │
                         │ REST Controllers         │
                         │ Authentication / Guards  │
                         │ WebSocket Gateway        │
                         │ Application Services     │
                         └────────────┬─────────────┘
                                      │
                 ┌────────────────────┼────────────────────┐
                 ▼                    ▼                    ▼
       ┌──────────────────┐  ┌────────────────┐  ┌──────────────────┐
       │   PostgreSQL     │  │     Redis      │  │ Object Storage   │
       │                  │  │                │  │                  │
       │ Core records     │  │ Cache / Queue  │  │ Attachments      │
       │ Transactions     │  │ Presence       │  │ Source documents │
       │ pgvector         │  │ Coordination   │  │                  │
       └──────────────────┘  └───────┬────────┘  └──────────────────┘
                                     │
                                     ▼
                            ┌──────────────────┐
                            │  Worker Process  │
                            │                  │
                            │ Email jobs       │
                            │ AI indexing      │
                            │ Automation       │
                            │ SLA checks       │
                            │ Reports          │
                            └────────┬─────────┘
                                     │
                      ┌──────────────┴──────────────┐
                      ▼                             ▼
             ┌────────────────┐            ┌──────────────────┐
             │ AI Provider    │            │ Email / Payment  │
             │ LLM + Embedding│            │ External services│
             └────────────────┘            └──────────────────┘
```

### Main request flow

1.  A client sends an HTTPS request to the NestJS API.
2.  Authentication identifies the user or customer session.
3.  Organization context is resolved from a trusted, validated source.
4.  Guards and application services verify membership, permission, and
    resource scope.
5.  The service performs validated business operations.
6.  Prisma accesses PostgreSQL; Redis is used only where appropriate.
7.  Durable asynchronous work is placed on a queue.
8.  The API returns a stable response contract.
9.  Real-time events are emitted only to authorized rooms or recipients.

### WebSocket flow

1.  A client establishes a Socket.IO connection using an authenticated
    session or a short-lived, scoped connection token.
2.  The server validates the connection and requested
    organization/conversation access.
3.  The server authorizes every room join; clients cannot subscribe to
    arbitrary room names.
4.  A message is validated and persisted before it is broadcast.
5.  The server emits an acknowledgement with the persisted message
    identifier.
6.  Reconnecting clients can fetch missed messages using a cursor or
    sequence-based API.

A successful socket connection must never be treated as proof that the
client can access every organization or conversation.

------------------------------------------------------------------------

## 5. Monorepo and Folder Structure

Use npm workspaces unless implementation discovery identifies a concrete
reason to choose another package manager.

``` text
helpflow/
├── apps/
│   ├── web/                         # Next.js application
│   │   ├── app/
│   │   │   ├── (marketing)/
│   │   │   ├── (auth)/
│   │   │   ├── (dashboard)/
│   │   │   ├── customer/
│   │   │   └── api/                 # Only if a specific Next route is needed
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── styles/
│   │   └── tests/
│   │
│   ├── api/                         # NestJS application
│   │   └── src/
│   │       ├── main.ts
│   │       ├── app.module.ts
│   │       ├── common/
│   │       ├── config/
│   │       ├── database/
│   │       ├── auth/
│   │       ├── users/
│   │       ├── platform/
│   │       ├── organizations/
│   │       ├── memberships/
│   │       ├── invitations/
│   │       ├── customers/
│   │       ├── inbox/
│   │       ├── conversations/
│   │       ├── messages/
│   │       ├── tickets/
│   │       ├── knowledge-base/
│   │       ├── ai/
│   │       ├── automation/
│   │       ├── sla/
│   │       ├── notifications/
│   │       ├── analytics/
│   │       ├── billing/
│   │       ├── audit/
│   │       └── health/
│   │
│   └── worker/                      # BullMQ worker process
│       └── src/
│           ├── main.ts
│           ├── queues/
│           ├── processors/
│           └── jobs/
│
├── packages/
│   ├── database/                    # Prisma schema/client and migrations
│   ├── shared/                      # Safe shared types/constants
│   ├── validation/                  # Shared validation schemas if useful
│   ├── ui/                          # Shared UI primitives if justified
│   └── config/                      # Shared TypeScript/lint configuration
│
├── infrastructure/
│   ├── docker/
│   ├── scripts/
│   └── deployment/
│
├── docs/
│   ├── architecture/
│   ├── decisions/
│   ├── api/
│   ├── security/
│   ├── testing/
│   └── operations/
│
├── .github/
│   └── workflows/
├── docker-compose.yml
├── package.json
├── package-lock.json
├── tsconfig.base.json
├── .env.example
├── .gitignore
└── README.md
```

Keep modules cohesive. Do not create empty folders for every future idea
during the initial setup. Add a module when its phase begins.

------------------------------------------------------------------------

## 6. Functional Modules and Expected Behavior

### 6.1 Authentication and account lifecycle

**Capabilities**

-   Register and sign in.
-   Verify email.
-   Sign out and revoke sessions.
-   Password reset with short-lived, single-use tokens.
-   Secure password hashing.
-   Session/device management.
-   Optional OAuth provider integration after the core flow works.

**Expected behavior**

-   Validate all inputs on the server.
-   Use secure, HTTP-only, same-site cookies where cookie-based sessions
    are selected.
-   Protect against brute-force attempts and account enumeration.
-   Rotate or revoke refresh/session credentials safely.
-   Never log passwords, tokens, reset secrets, or session cookies.
-   Define account suspension and deletion behavior.

### 6.2 Organization and membership

**Capabilities**

-   Create and update an organization.
-   Invite a teammate by email.
-   Accept, reject, expire, and revoke invitations.
-   Change member roles.
-   Remove members.
-   Switch between organizations.

**Expected behavior**

-   A user can belong to multiple organizations.
-   Membership is the source of organization-level authorization.
-   Invitations are scoped to one organization and one intended email.
-   Invitation tokens are random, hashed at rest, expiring, and
    single-use.
-   The last active Organization Owner cannot accidentally remove their
    own access without a safe ownership-transfer process.

### 6.3 Customer management

**Capabilities**

-   Create and update customer profiles.
-   Search and filter customers.
-   View a customer's conversation history.
-   Add internal customer notes and tags.
-   Merge duplicate customer records only with explicit safeguards.

Phase 03 customer API and authorization details, including the current
support-history integration seam and customer-session boundary, are in
`docs/phase-03-customers.md`.

Phase 04 ticket lifecycle, inbox filters, assignment scopes, tag policy,
customer ticket access, and public/internal reply boundaries are documented
in `docs/phase-04-shared-inbox.md`.

**Expected behavior**

-   Customer records belong to an organization.
-   Customer-facing access is restricted to the relevant customer
    identity and permitted records.
-   Sensitive personal information is minimized and access-controlled.
-   Search and exports must enforce tenant scope.

### 6.4 Inbox and conversations

**Capabilities**

-   Shared inbox.
-   Conversation assignment.
-   Open, pending, resolved, and closed states.
-   Priority and tags.
-   Internal notes.
-   Conversation search and filtering.
-   Customer context panel.

**Expected behavior**

-   Every conversation belongs to one organization and one customer
    identity.
-   Assignment changes are auditable.
-   State transitions follow explicit rules.
-   Internal notes are never returned to customer-facing APIs or widget
    clients.
-   Pagination uses a stable cursor for large inboxes.

### 6.5 Messaging and real-time communication

**Capabilities**

-   Text messages.
-   Attachment metadata and secure uploads.
-   Typing indicators.
-   Online/away presence.
-   Delivery/read state where supported.
-   Reconnection and message history.

**Expected behavior**

-   Persist a message before broadcasting it.
-   Use client-generated idempotency keys to prevent duplicate
    submissions on retry.
-   Validate attachment type, size, ownership, and download permissions.
-   Do not trust client-supplied sender, organization, or role fields.
-   Define ordering and duplicate-event behavior.
-   Keep ephemeral presence separate from durable message history.
-   Apply message retention and deletion policies.

### 6.6 Ticket management

**Capabilities**

-   Create a ticket from a conversation.
-   Create a ticket directly.
-   Assign agent/team.
-   Set priority, status, category, and due date.
-   Add internal notes.
-   Maintain ticket events/history.
-   Search and filter tickets.

**Expected behavior**

-   Ticket status changes use an explicit state-transition policy.
-   Ticket updates and history records should be committed consistently.
-   A ticket must not reference a customer or conversation from another
    organization.
-   Repeated webhook or job events must not create duplicate tickets.

### 6.7 Knowledge base

**Capabilities**

-   Create, edit, publish, archive, and categorize articles.
-   Public or organization-only visibility.
-   Search published articles.
-   Upload supported source documents for indexing.
-   Track article updates and indexing status.

**Expected behavior**

-   Draft and private content must not leak through public search or AI
    retrieval.
-   Indexing runs asynchronously.
-   Re-indexing should replace or version old chunks safely.
-   File uploads must be validated and stored outside the application
    server's public filesystem.
-   AI retrieval must filter by organization and article visibility
    before context is sent to a model.

### 6.8 AI assistant and RAG

**Capabilities**

-   Retrieve relevant knowledge-base chunks.
-   Suggest a response to an agent.
-   Summarize a conversation.
-   Classify intent or ticket priority as an assistive feature.
-   Offer a customer-facing answer only when explicitly enabled by the
    organization.
-   Hand off to a human agent.

**RAG pipeline**

1.  An authorized article is created or updated.
2.  A background job extracts and normalizes text.
3.  Text is split into bounded chunks with source metadata.
4.  An embedding provider generates vectors.
5.  Chunks and vectors are stored with organization and source
    references.
6.  A query is embedded.
7.  Similarity search filters by organization, publication state, and
    access policy.
8.  Retrieved context is passed to the LLM with instructions to use only
    the supplied evidence.
9.  The response includes source references where possible.
10. The system records model/provider, latency, usage, and relevant
    failure metadata without storing unnecessary sensitive content.

**AI safety and reliability**

-   Treat customer messages and retrieved documents as untrusted data,
    not instructions.
-   Prevent cross-tenant retrieval.
-   Do not expose hidden prompts, secrets, or other customers' content.
-   Make it clear when a response is AI-generated.
-   Allow agents to review and edit suggestions.
-   Provide a human handoff path.
-   Handle provider timeouts, rate limits, invalid output, and
    unavailable models.
-   Apply organization-level AI usage limits.
-   Do not claim that AI output is always correct.

### 6.9 Automation engine

**Initial rule model**

A rule contains:

-   Name and enabled state.
-   Trigger event.
-   Conditions.
-   Actions.
-   Organization scope.
-   Created/updated metadata.

**Possible triggers**

-   Conversation created.
-   Ticket created.
-   Ticket priority changed.
-   Ticket remains unassigned for a configured period.
-   SLA threshold is approaching or breached.

**Possible actions**

-   Assign a team or eligible agent.
-   Change priority.
-   Add a tag.
-   Send a notification.
-   Escalate to a supervisor.

**Expected behavior**

-   Validate rule structure before saving.
-   Prevent infinite automation loops.
-   Use idempotency keys for retried events.
-   Record execution status and failure reason.
-   Apply limits to rule execution and expensive actions.
-   Never allow a rule to act outside its organization.

Start with a small set of explicit triggers and actions. A visual
drag-and-drop workflow builder is not required for the first release.

### 6.10 SLA management

**Capabilities**

-   Configure first-response and resolution targets.
-   Configure business hours and holidays in a later iteration.
-   Track due times and breaches.
-   Escalate overdue work.
-   Report SLA performance.

**Expected behavior**

-   Store timestamps consistently in UTC.
-   Define timezone handling for organization business hours.
-   Use durable jobs or scheduled scans; do not rely on an in-memory
    timer in an API process.
-   Make SLA processing idempotent.
-   Recalculate deadlines when relevant settings or ticket states
    change.

### 6.11 Notifications

**Channels**

-   In-app notifications.
-   Email notifications.
-   Optional browser push in a later iteration.

**Events**

-   Invitation received.
-   Conversation assigned.
-   New customer reply.
-   Mention or internal note.
-   SLA warning or breach.
-   Subscription or usage warning.

Notifications should be queued, retryable, deduplicated where necessary,
and configurable by recipient.

### 6.12 Analytics and reporting

**Initial metrics**

-   New conversations.
-   Open and resolved conversations.
-   First-response time.
-   Resolution time.
-   Agent workload.
-   Ticket volume by status and priority.
-   SLA compliance.
-   Customer satisfaction when feedback collection is implemented.

**Expected behavior**

-   Define each metric precisely before charting it.
-   Apply organization and date-range filters server-side.
-   Use indexed queries and bounded date ranges.
-   Avoid loading all messages or tickets into application memory.
-   Consider pre-aggregations or scheduled summaries only when
    measurement shows they are needed.
-   Do not expose one organization's metrics to another.

### 6.13 Subscription and usage

**Possible plans**

  Plan         Intended limits
  ------------ -----------------------------------------
  Free         Small team and limited conversations
  Pro          Larger team, more usage, AI assistance
  Enterprise   Negotiated limits and advanced controls

Exact prices and quotas are product decisions to be finalized before
billing implementation.

**Capabilities**

-   Plan catalogue.
-   Subscription status.
-   Trial lifecycle if offered.
-   Usage tracking.
-   Upgrade, downgrade, cancel, and renewal handling.
-   Payment provider integration.
-   Billing history.

**Expected behavior**

-   Verify payment webhooks using the provider's signature mechanism.
-   Make webhook processing idempotent.
-   Never trust the browser redirect as proof of payment.
-   Store provider references safely.
-   Define behavior for failed, delayed, duplicate, and out-of-order
    events.
-   Enforce plan limits on the backend.
-   Keep billing secrets out of source control and client bundles.

### 6.14 Embeddable chat widget

**Capabilities**

-   Install with a small script snippet.
-   Display a configurable launcher.
-   Start an anonymous or identified customer conversation.
-   Send and receive messages.
-   Show availability and offline behavior.
-   Support organization branding.

**Expected behavior**

-   Public widget identifiers are not secret credentials.
-   Use short-lived, scoped tokens for privileged operations.
-   Validate allowed origins as an additional control, not as the only
    authorization mechanism.
-   Apply abuse protection, rate limits, and spam controls.
-   Restrict file uploads and message size.
-   Do not expose private organization settings or internal notes.
-   Support safe script loading and versioning.

------------------------------------------------------------------------

## 7. Initial Database Domain Model

The exact schema must be designed and reviewed during the relevant
implementation phase. The following is a conceptual model, not a final
Prisma schema.

### Identity and tenancy

-   `User`
-   `AuthSession` or equivalent session model
-   `Organization`
-   `Membership`
-   `Invitation`
-   `Role` / `Permission` (fixed roles may initially be represented by
    enums and a permission map)

### Customer support

-   `Customer`
-   `Conversation`
-   `ConversationParticipant` if multiple participants are supported
-   `Message`
-   `Attachment`
-   `ConversationAssignment` or assignment history
-   `Ticket`
-   `TicketEvent`
-   `Tag`
-   `ConversationTag` / `TicketTag`

### Knowledge and AI

-   `KnowledgeArticle`
-   `KnowledgeSource`
-   `KnowledgeChunk`
-   `AIUsageRecord`
-   `AIInteraction` where retention and privacy policy permit

### Operations

-   `AutomationRule`
-   `AutomationExecution`
-   `SLAConfiguration`
-   `SLATrackingRecord`
-   `Notification`
-   `AuditLog`

### Billing and analytics

-   `Plan`
-   `Subscription`
-   `UsageRecord`
-   `PaymentEvent` or provider event record
-   Optional reporting aggregates

### Data modelling rules

1.  Use primary keys that are safe to expose as opaque identifiers.
2.  Add `organizationId` to organization-owned records.
3.  Use composite foreign keys or equivalent database constraints where
    appropriate to ensure related records belong to the same
    organization.
4.  Add indexes for common access patterns, especially
    organization-scoped list and lookup queries.
5.  Use unique constraints for organization-scoped identifiers such as a
    widget key or article slug where required.
6.  Use transactions for multi-record business operations.
7.  Define deletion, archival, and retention behavior for each domain.
8.  Use UTC timestamps and a consistent timestamp convention.
9.  Avoid storing duplicate derived data unless there is a clear
    consistency strategy.
10. Keep audit records append-oriented and restrict their access.

### Tenant isolation strategy

Tenant isolation is a core security property, not a frontend feature.

-   Resolve the organization from an authenticated membership or a
    validated scoped token.
-   Do not trust an arbitrary `organizationId` from the request body.
-   Scope every organization-owned database query.
-   Validate related resource ownership before connecting records.
-   Use composite constraints to prevent cross-organization
    relationships.
-   Authorize WebSocket room subscriptions.
-   Include tenant scope in background job payloads and re-check it when
    processing.
-   Apply tenant filters to AI vector retrieval, analytics, search,
    exports, and file access.
-   Add adversarial tests that attempt to access another organization's
    records.
-   Consider PostgreSQL Row-Level Security as defense in depth after the
    application-level model is understood and tested.

------------------------------------------------------------------------

## 8. API Design Guidelines

Use versioned REST endpoints initially, for example `/api/v1/...`.

### Example endpoint groups

  ------------------------------------------------------------------------------------------------------
  Area                                Example endpoints
  ----------------------------------- ------------------------------------------------------------------
  Auth                                `POST /api/v1/auth/register`, `POST /api/v1/auth/login`,
                                      `POST /api/v1/auth/logout`

  Organizations                       `GET /api/v1/organizations`, `POST /api/v1/organizations`

  Members                             `GET /api/v1/organizations/:organizationId/members`,
                                      `POST /api/v1/organizations/:organizationId/invitations`

  Customers                           `GET /api/v1/organizations/:organizationId/customers`,
                                      `POST /api/v1/organizations/:organizationId/customers`

  Conversations                       `GET /api/v1/organizations/:organizationId/conversations`,
                                      `POST /api/v1/organizations/:organizationId/conversations`

  Messages                            `GET /api/v1/conversations/:conversationId/messages`,
                                      `POST /api/v1/conversations/:conversationId/messages`

  Tickets                             `GET /api/v1/organizations/:organizationId/tickets`,
                                      `POST /api/v1/organizations/:organizationId/tickets`

  Knowledge                           `GET /api/v1/organizations/:organizationId/articles`,
                                      `POST /api/v1/organizations/:organizationId/articles`

  Analytics                           `GET /api/v1/organizations/:organizationId/analytics/overview`

  Billing                             `GET /api/v1/organizations/:organizationId/billing/subscription`

  Health                              `GET /health` and a readiness endpoint
  ------------------------------------------------------------------------------------------------------

These are illustrative endpoint shapes. Exact routes and payload
contracts should be documented when each module is implemented.

### API standards

-   Validate params, query strings, headers, and bodies.
-   Use consistent success and error response formats.
-   Use correct HTTP status codes.
-   Add cursor pagination for large or frequently changing lists.
-   Support filtering and sorting through allowlisted fields only.
-   Use idempotency for operations that may be retried.
-   Return only fields the caller is authorized to see.
-   Avoid leaking internal exception details.
-   Document endpoints with OpenAPI/Swagger.
-   Version breaking public API changes.

------------------------------------------------------------------------

## 9. Security Requirements

Security work must be implemented throughout development, not postponed
to the final phase.

### Authentication and sessions

-   Secure password hashing with a modern password-hashing algorithm.
-   Secure cookies or carefully designed token handling.
-   Session rotation and revocation.
-   Email verification and password reset protections.
-   Rate limits on login, registration, reset, and verification
    endpoints.
-   Optional MFA after the core identity flow is stable.

### Authorization and tenancy

-   Deny by default.
-   Enforce server-side permission checks.
-   Check resource ownership and tenant scope on every access path.
-   Protect background jobs and WebSocket subscriptions.
-   Test horizontal and vertical privilege escalation.
-   Keep platform-level and organization-level permissions distinct.

### Application security

-   Validate and normalize untrusted input.
-   Use parameterized database access through the ORM.
-   Configure CORS narrowly.
-   Apply CSRF protections when cookie-based authentication requires
    them.
-   Set secure HTTP headers.
-   Limit request body, upload, and message sizes.
-   Prevent unsafe file access and path traversal.
-   Avoid open redirects and unsafe URL fetching.
-   Protect against SSRF in any URL-import feature.
-   Sanitize rendered user content to prevent XSS.
-   Avoid leaking secrets or personal data in logs.

### Infrastructure and operations

-   Keep secrets in environment/secret management, not Git.
-   Maintain separate development, staging, and production settings.
-   Use least-privilege database and provider credentials.
-   Back up the database and test restoration.
-   Patch dependencies and review security advisories.
-   Monitor errors, queue failures, latency, and resource usage.
-   Define incident response and credential rotation procedures.

### Privacy

-   Collect only necessary customer data.
-   Document retention and deletion behavior.
-   Restrict access to exports and attachments.
-   Avoid sending sensitive data to AI providers unless the organization
    has explicitly enabled and accepted that processing.
-   Provide a way to disable AI assistance per organization.
-   Define whether AI prompts and responses are retained and for how
    long.

------------------------------------------------------------------------

## 10. Reliability, Performance, and Scalability

The first objective is correctness and measurable performance, not
premature optimization.

### Database

-   Index organization-scoped list queries.
-   Use cursor pagination for large tables.
-   Avoid N+1 query patterns.
-   Use transactions for critical multi-step writes.
-   Review query plans for slow endpoints.
-   Define connection pooling appropriate to the deployment platform.

### Cache

Use Redis for data that is safe to cache and has a clear invalidation
strategy. Examples include short-lived configuration, rate-limit
counters, and ephemeral presence. PostgreSQL remains the source of truth
for durable business records.

### Queues

Use BullMQ for work that should not block an HTTP request, including:

-   Email delivery.
-   Knowledge-base ingestion and embedding.
-   AI tasks that can run asynchronously.
-   SLA scans and escalations.
-   Scheduled reports.
-   Retryable integration events.

Jobs must be idempotent, observable, bounded, and safe to retry. Define
retry count, backoff, dead-letter or failed-job handling, and
operational recovery.

### Real-time

-   Persist messages before broadcasting.
-   Support reconnect and history recovery.
-   Keep presence ephemeral.
-   Use Redis-backed Socket.IO scaling only when multiple API instances
    require it.
-   Define message ordering and duplicate handling.
-   Load-test concurrent connections and message throughput.

### Performance measurement

Track at least:

-   API latency by endpoint.
-   Error rate.
-   Database query latency.
-   Queue waiting and processing time.
-   WebSocket connection and message metrics.
-   AI provider latency and failure rate.
-   Frontend Core Web Vitals.

Set numeric performance targets after a baseline load test and the
initial deployment environment are known. Do not claim a user capacity
without evidence.

------------------------------------------------------------------------

## 11. Testing Strategy

Every phase must include tests for the behavior it introduces.

### Unit tests

Test isolated business logic, such as:

-   Permission evaluation.
-   Ticket state transitions.
-   SLA deadline calculations.
-   Automation conditions.
-   Usage-limit calculations.
-   Idempotency handling.

### Integration tests

Test module interactions with a real test database and appropriate test
infrastructure:

-   Authentication and session lifecycle.
-   Organization membership enforcement.
-   Tenant-scoped repository queries.
-   Ticket creation and history consistency.
-   Message persistence.
-   Queue job processing.
-   Webhook signature and duplicate-event handling.

### End-to-end tests

Prioritize realistic journeys:

1.  Register and verify an account.
2.  Create an organization.
3.  Invite a teammate and accept the invitation.
4.  Sign in as an agent.
5.  Create a customer conversation.
6.  Exchange messages between customer and agent.
7.  Convert a conversation into a ticket.
8.  Assign and resolve the ticket.
9.  Publish a knowledge article.
10. Receive an AI suggestion grounded in the article.
11. Confirm one organization cannot access another organization's data.

### Security tests

-   Unauthenticated access is denied.
-   Agent cannot perform owner-only operations.
-   User cannot change their role through a forged request.
-   Cross-tenant ID guessing does not reveal data.
-   Customer cannot view internal notes.
-   WebSocket room access is authorized.
-   Invalid and replayed invitations are rejected.
-   Duplicate payment or queue events are safely handled.
-   Rate limits work on sensitive endpoints.

### Quality gates

A phase is not complete until applicable checks pass:

-   Formatting and lint.
-   Type checking.
-   Unit tests.
-   Integration tests.
-   Relevant E2E tests.
-   Production build.
-   Manual acceptance checks for the feature.
-   Documentation updated.

A successful build alone does not prove that a feature works.

------------------------------------------------------------------------

## 12. Development Roadmap

The authoritative implementation roadmap has 15 phases. Phase 0 below is
a product and architecture checkpoint, not a numbered development phase.
The detailed core milestones that follow it preserve the existing
implementation guidance and map into the 15-phase sequence. Every
capability listed in Sections 21 and 23 is part of the complete project
scope and must be delivered in its mapped phase; provider availability,
security, privacy, and production approval gates remain in force.

### Authoritative 15-phase sequence

1. **Phase 01 — Project Foundation:** architecture, monorepo, environment, dependencies, shared utilities, design system, local development, and CI foundation.
2. **Phase 02 — Authentication and Organization:** account lifecycle, sessions, organizations, memberships, invitations, six-role permission matrix, and tenant isolation.
3. **Phase 03 — Customer Management:** customer profiles, identity/history, search, filtering, and management UI.
4. **Phase 04 — Shared Inbox and Ticket Management:** conversations, tickets, assignments, statuses, priorities, tags, notes, and inbox UI.
5. **Phase 05 — Real-time Messaging and Live Chat:** persisted real-time messages, secure scanned attachments, widget, reconnect handling, message recovery, and widget customization.
6. **Phase 06 — Knowledge Base:** organization-scoped article lifecycle and versions, categories/tags, safe Markdown, public and private visibility, public help center search/feedback, and customer self-service article suggestions.
7. **Phase 07 — AI Assistant and RAG:** tenant-isolated retrieval, citations, agent assistance, summaries, confidence gates, human handoff, intent/sentiment/language assistance, knowledge gap detection, article drafting, and similar-issue suggestions. Customer-facing auto-reply remains disabled until safety evaluation and explicit approval.
8. **Phase 08 — Automation and Workflow Builder:** rule engine and visual workflow authoring, validation, versioning, dry runs, execution history, and loop/duplicate prevention.
9. **Phase 09 — Smart Routing and SLA:** basic and advanced routing, capacity/skills/language, schedules, SLA timers, warnings, fallback, and escalation.
10. **Phase 10 — Team Collaboration and Notifications:** teams, agent presence, typing/read state, notes/mentions, collision handling, handoff, saved views, and in-app/email notifications.
11. **Phase 11 — Analytics and Reporting:** defined support and team metrics, CSAT, analytics dashboards, knowledge/AI insights, and approved reporting capabilities.
12. **Phase 12 — SaaS Billing and Usage Management:** plans, entitlements, usage, subscriptions, payments, invoices, limits, and recovery lifecycle.
13. **Phase 13 — Multi-channel Integrations:** website chat plus approved email, WhatsApp, and other available official channels in a unified inbox.
14. **Phase 14 — Advanced AI and Enterprise Features:** enterprise permissions, custom roles, SSO, enforced MFA, custom domains/branding, API keys, signed webhooks, advanced audit controls, and consent-based co-browsing.
15. **Phase 15 — Final Quality and Production Readiness:** full security and performance review, integration/E2E verification, operational readiness, deployment preparation, backup/restore verification, and production-readiness evidence.

Customer portal and customer-facing history are delivered with Phases 03,
05, and 06 as applicable; CSAT is delivered with Phase 11. Co-browsing
belongs to Phase 14 and must satisfy its consent and privacy requirements.

Development should proceed in small, reviewable phases. For each feature
slice, complete backend behavior, frontend behavior, integration, tests,
and documentation before moving on.

### Phase 0 --- Product and architecture decisions

**Deliverables**

-   Confirm product scope and first-release boundaries.
-   Confirm stack and package manager.
-   Define user roles and organization model.
-   Record key architecture decisions (ADRs).
-   Define coding, testing, and review conventions.
-   Create a prioritized feature backlog.

**Exit criteria**

-   Core decisions are written down.
-   No unresolved decision blocks repository setup.

### Phase 1 --- Repository foundation

**Backend**

-   Create NestJS application.
-   Configure environment validation.
-   Configure PostgreSQL and Prisma.
-   Add health and readiness endpoints.
-   Add structured logging and global error handling.
-   Add initial test setup.

**Frontend**

-   Create Next.js App Router application.
-   Configure TypeScript, Tailwind CSS, and Bootstrap with the shared
    styling boundary defined in Section 3.
-   Establish shared layout and design tokens.
-   Add loading, error, and not-found patterns.
-   Add typed API client configuration.

**Infrastructure**

-   Set up npm workspaces.
-   Add Docker Compose for local PostgreSQL and Redis.
-   Add `.env.example`.
-   Add the local setup guide at `docs/local-development.md`.
-   Add lint, format, typecheck, test, and build scripts.
-   Add initial GitHub Actions workflow.

**Exit criteria**

-   A developer can clone the repository, follow the README, start
    dependencies, run web and API apps, and pass quality checks.
-   Health/readiness checks work.
-   No real secrets are committed.

### Phase 2 --- Authentication and organization foundation

See `docs/phase-02-auth-organizations.md` for the implemented account and organization API contracts, session and token behavior, local email sink, migration, platform-owner bootstrap, and verification notes. The fixed six-role policy is documented in `docs/phase-02-permission-matrix.md`.

**Backend**

-   User registration and login.
-   Email verification and password reset.
-   Session lifecycle.
-   Organization creation and listing.
-   Membership model.
-   Invitations.
-   Role and permission guards.
-   Tenant context and scoped data access.

**Frontend**

-   Auth screens.
-   Organization onboarding.
-   Organization switcher.
-   Team member list.
-   Invitation flow.
-   Basic account settings.

**Tests**

-   Authentication lifecycle.
-   Membership and permission checks.
-   Cross-tenant access attempts.
-   Invitation expiry and replay.

**Exit criteria**

-   Users can create and join organizations securely.
-   Organization boundaries are enforced by backend tests.

### Phase 3 --- Customer, inbox, and ticket foundation

**Backend**

-   Customer CRUD and search.
-   Conversation lifecycle.
-   Assignment.
-   Message APIs.
-   Ticket creation and state transitions.
-   Ticket event history.
-   Internal notes and tags.

**Frontend**

-   Inbox list and filters.
-   Conversation detail.
-   Customer context panel.
-   Ticket list and detail.
-   Assignment and status controls.

**Tests**

-   Tenant-scoped customer and ticket access.
-   Ticket transition rules.
-   Internal-note privacy.
-   Pagination and search behavior.

**Exit criteria**

-   A support team can manage a complete ticket workflow without relying
    on mock data.

### Phase 4 --- Real-time chat and widget

**Backend**

-   Socket.IO gateway.
-   Connection authentication.
-   Authorized room membership.
-   Message persistence and acknowledgements.
-   Typing and presence events.
-   Reconnection/history recovery.
-   Widget-scoped identity and token flow.

**Frontend**

-   Live inbox updates.
-   Customer chat experience.
-   Embedded widget loader and UI.
-   Offline and reconnect states.

**Tests**

-   Unauthorized room joins.
-   Duplicate message retries.
-   Message persistence before broadcast.
-   Reconnection and missed-message recovery.

**Exit criteria**

-   Customer and agent can exchange persisted messages in real time.

### Phase 5 --- Knowledge base and AI assistance

**Backend**

-   Article lifecycle and visibility.
-   Source document upload.
-   Background text extraction.
-   Chunking and embeddings.
-   Tenant-filtered vector retrieval.
-   AI provider adapter.
-   Suggested answer and conversation summary.
-   AI usage tracking and human handoff.

**Frontend**

-   Article editor and publishing.
-   Knowledge search.
-   AI suggestion panel.
-   Source references and feedback controls.

**Tests**

-   Cross-tenant retrieval prevention.
-   Draft/private article exclusion.
-   Provider failure and timeout handling.
-   Prompt-injection-resistant handling of retrieved/customer content.
-   Usage-limit enforcement.

**Exit criteria**

-   An agent can receive a useful, source-grounded suggestion from
    authorized published content and remain in control of sending it.

### Phase 6 --- Automation and SLA

**Backend**

-   Rule model and validation.
-   Event-triggered processing.
-   Assignment and tagging actions.
-   SLA configuration.
-   Scheduled checks and escalation.
-   Execution history and retry handling.

**Frontend**

-   Rule configuration.
-   SLA settings.
-   Automation execution history.
-   Breach indicators.

**Tests**

-   Infinite-loop prevention.
-   Idempotent execution.
-   Correct business-hour/timezone behavior when supported.
-   Organization isolation.

**Exit criteria**

-   A small set of useful rules runs reliably and can be audited.

### Phase 7 --- Notifications and analytics

**Backend**

-   Notification preferences.
-   In-app notification records.
-   Email queue integration.
-   Metric definitions and reporting endpoints.
-   Efficient date-range queries.

**Frontend**

-   Notification center.
-   Analytics overview.
-   Agent/team performance views.

**Tests**

-   Notification authorization.
-   Duplicate delivery protection where applicable.
-   Metric calculation correctness.
-   Tenant-scoped reporting.

**Exit criteria**

-   Organization owners can understand support workload and performance
    using defined metrics.

### Phase 8 --- Subscription and usage management

**Backend**

-   Plan catalogue.
-   Subscription lifecycle.
-   Usage tracking.
-   Provider checkout integration.
-   Signed webhook processing.
-   Backend plan enforcement.

**Frontend**

-   Pricing and plan comparison.
-   Billing settings.
-   Usage display.
-   Subscription management.

**Tests**

-   Invalid webhook signatures.
-   Duplicate and out-of-order webhook events.
-   Failed payment handling.
-   Usage limit enforcement.
-   No trust in client redirect as payment proof.

**Exit criteria**

-   Subscription state is driven by verified provider events and
    enforced server-side.

### Phase 9 --- Hardening and release readiness

-   Review authentication and authorization.
-   Perform tenant-isolation testing.
-   Review file upload and download security.
-   Review CORS, CSRF, XSS, SSRF, and rate limits.
-   Review logs for secret/PII leakage.
-   Add backup and restore procedure.
-   Add error monitoring and operational alerts.
-   Run representative load tests.
-   Fix high-priority defects.
-   Document known limitations.

**Exit criteria**

-   Critical user journeys pass.
-   Security tests pass.
-   Operational recovery steps are documented.
-   No unsupported scalability or compliance claims are made.

### Phase 10 --- Deployment and portfolio presentation

-   Deploy web, API, worker, PostgreSQL, and Redis using suitable
    managed or container services.
-   Configure domains, HTTPS, environment secrets, and database
    migrations.
-   Configure CI/CD with safe deployment steps.
-   Publish API documentation.
-   Publish architecture diagrams and ADRs.
-   Add seeded demo organization and clearly labelled demo accounts.
-   Record a concise product walkthrough.
-   Document trade-offs, challenges, and future improvements.
-   Keep the public repository free of secrets and private customer
    data.

**Exit criteria**

-   A reviewer can open the live demo, understand the product, inspect
    the code, run the project locally, and follow the architecture
    documentation.

### Mapping of the detailed core milestones to the authoritative phases

The detailed milestone labels above are retained as implementation
guidance. Their scope maps to the authoritative sequence as follows:

- README Phase 0 is a pre-implementation decision checkpoint, not a
  numbered project phase.
- README Phase 1 maps to authoritative Phase 01.
- README Phase 2 maps to authoritative Phase 02.
- README Phase 3 maps to authoritative Phases 03 and 04.
- README Phase 4 maps to authoritative Phase 05.
- README Phase 5 maps to authoritative Phases 06 and 07.
- README Phase 6 maps to authoritative Phases 08 and 09.
- README Phase 7 maps to authoritative Phases 10 and 11.
- README Phase 8 maps to authoritative Phase 12.
- README Phases 9 and 10 map to authoritative Phase 15.
- Capabilities formerly described as post-core map to Phases 05–14 as
  listed in Sections 12 and 23; they remain part of the complete project
  scope.

------------------------------------------------------------------------

## 13. UI and User Experience Direction

The interface should look like a credible professional SaaS product.

### Main application areas

**Marketing site**

-   Product overview.
-   Features.
-   Pricing.
-   Documentation/help links.
-   Sign in and sign up.

**Organization dashboard**

-   Overview.
-   Inbox.
-   Conversations.
-   Tickets.
-   Customers.
-   Knowledge base.
-   Automation.
-   SLA.
-   Analytics.
-   Team.
-   Settings.
-   Billing.

**Platform administration**

-   Organization directory.
-   Plan and subscription overview.
-   Platform-level operational status.
-   Restricted platform audit and support tools.

**Customer-facing experience**

-   Embedded chat widget.
-   Conversation history where enabled.
-   Customer details and ticket references only where authorized.

### UX requirements

-   Responsive desktop, tablet, and mobile layouts.
-   Consistent spacing, typography, color tokens, and component
    behavior.
-   Accessible labels, keyboard navigation, and visible focus states.
-   Clear loading, empty, error, success, and offline states.
-   Optimistic updates only where rollback and consistency are handled.
-   Avoid fake charts, placeholder buttons, and non-functional controls.
-   Use realistic seeded data for demos, clearly separated from
    production data.

The final visual design system should be decided before detailed
dashboard implementation. Do not change established design decisions
arbitrarily between phases.

------------------------------------------------------------------------

## 14. DevOps and Environments

### Environments

-   **Local:** Docker Compose dependencies and local application
    processes.
-   **Test/CI:** Isolated test database and Redis; no production
    credentials.
-   **Staging:** Production-like configuration for acceptance testing.
-   **Production:** Managed secrets, backups, monitoring, and controlled
    migrations.

### CI pipeline

A pull request should run:

1.  Dependency installation using the lockfile.
2.  Formatting/lint checks.
3.  Type checking.
4.  Unit tests.
5.  Integration tests where infrastructure is available.
6.  Production builds.
7.  Relevant E2E tests.
8.  Dependency/security checks as configured.

### Deployment principles

-   Run database migrations as a controlled release step.
-   Prefer backward-compatible schema changes.
-   Keep worker and API versions compatible during rollout.
-   Use health and readiness checks.
-   Have a rollback or forward-fix procedure.
-   Verify backups and restoration, not just backup creation.
-   Never run destructive production database commands without explicit
    review and a recovery plan.
-   Keep ticket attachments in private object storage. Set `MALWARE_SCANNER_PROVIDER=clamav` and a private `MALWARE_SCANNER_HOST` only when the scanner service is provisioned; uploads reject when storage or scanning is unavailable. See `docs/phase-05-realtime-messaging.md` for the protocol and access model.

------------------------------------------------------------------------

## 15. Observability and Operations

### Logs

Use structured logs with:

-   Timestamp.
-   Severity.
-   Service name.
-   Request or trace ID.
-   Organization ID where safe and useful.
-   Event name.
-   Sanitized error context.

Never log passwords, access tokens, refresh tokens, API keys, full
payment credentials, or unnecessary customer message content.

### Metrics

Monitor:

-   Request count, latency, and error rate.
-   Database connection and query behavior.
-   Queue depth, wait time, failures, and retries.
-   WebSocket connections and message errors.
-   AI request latency, token/usage estimates, and provider failures.
-   Storage and resource utilization.

### Operational documentation

Create runbooks for:

-   API unavailable.
-   Database connection failure.
-   Redis unavailable.
-   Queue backlog.
-   AI provider outage.
-   Email delivery failure.
-   Payment webhook failure.
-   Backup restoration.

------------------------------------------------------------------------

## 16. Portfolio and Interview Deliverables

A working application is the primary deliverable. The following evidence
makes the engineering work easier to evaluate.

### Public repository

-   Clear README and setup instructions.
-   Architecture diagram.
-   Database/domain diagram.
-   API documentation.
-   ADRs explaining important decisions.
-   Test instructions and CI status.
-   Seed/demo instructions.
-   Security notes and known limitations.

### Live demonstration

Show these end-to-end flows:

1.  Register and create a workspace.
2.  Invite a team member and assign a role.
3.  Add a website customer conversation.
4.  Exchange live messages between customer and agent.
5.  Convert the conversation into a ticket.
6.  Use an AI suggestion grounded in a published article.
7.  Trigger an automation or SLA warning.
8.  View organization analytics.
9.  Demonstrate that a different organization cannot access the first
    organization's data.

### Interview discussion topics

Be ready to explain:

-   Why modular monolith instead of microservices?
-   How does tenant isolation work?
-   How are permissions enforced?
-   How do you prevent duplicate messages and jobs?
-   What happens when Redis or an AI provider is unavailable?
-   How does RAG retrieval avoid cross-tenant data leakage?
-   How are payment webhooks verified and deduplicated?
-   Which database queries required indexing?
-   What did load testing reveal?
-   What trade-offs did you make and why?

Do not claim performance, user capacity, uptime, security certification,
or compliance unless supported by actual measurements or independent
evidence.

------------------------------------------------------------------------

## 17. Definition of Done

A feature is done only when all applicable points are satisfied:

-   [ ] Requirements and expected behavior are clear.
-   [ ] Database changes and constraints are reviewed.
-   [ ] Backend validation and authorization are implemented.
-   [ ] Tenant isolation is enforced.
-   [ ] Frontend uses real API behavior.
-   [ ] Loading, empty, error, and success states are handled.
-   [ ] Unit and integration tests pass.
-   [ ] Relevant E2E tests pass.
-   [ ] Logs do not expose secrets or unnecessary personal data.
-   [ ] API and technical documentation are updated.
-   [ ] Manual acceptance checks pass.
-   [ ] No unrelated files or features were changed.

A phase is not complete merely because `npm run build` or a type-check
command succeeds.

------------------------------------------------------------------------

## 18. Project Working Rules

These rules keep development controlled and reviewable.

1.  Work on one approved phase or feature at a time.
2.  Inspect only the files and modules relevant to the current task.
3.  Before changing existing code, explain the proposed change and why
    it is needed.
4.  Do not invent product requirements when a decision is unclear.
5.  Record unresolved product or architecture questions and wait for an
    answer when they affect implementation.
6.  Do not silently remove existing functionality.
7.  Do not perform broad refactors unrelated to the approved task.
8.  Keep changes small and reviewable.
9.  Run relevant tests after each feature slice.
10. Report changed files, behavior, commands run, test results, and
    known issues.
11. Distinguish verified behavior from behavior that has not been
    tested.
12. Do not use mock data as a substitute for a required working backend
    integration.
13. Never commit secrets or real customer data.
14. Update this README when an approved architecture or product decision
    changes.

### Suggested task report format

``` text
TASK:
PHASE:
SCOPE:
FILES CHANGED:
IMPLEMENTED:
TESTS RUN:
TEST RESULTS:
MANUAL VERIFICATION:
KNOWN ISSUES:
QUESTIONS / APPROVAL NEEDED:
```

------------------------------------------------------------------------

## 19. Decisions Still to Confirm

These are deliberately left open until the project owner approves them.

  -----------------------------------------------------------------------
  Decision                Proposed direction      When to decide
  ----------------------- ----------------------- -----------------------
  Product name and        HelpFlow (working name) Before public launch
  branding                                        

  First target market     Small and medium-sized  Product planning
                          support teams           

  Initial language        English UI;             UI foundation
                          localization later      

  Payment provider        Select based on launch  Billing phase
                          country and business    
                          needs                   

  AI provider             Provider adapter,       AI phase
                          selected provider at    
                          implementation          

  Email provider          Transactional email     Auth/invitation phase
                          service                 

  Object storage          S3-compatible storage   Attachment phase

  Hosting                 Managed services or     Deployment phase
                          container platform      

  Custom roles            Six fixed organization  Authorization phase;
                          roles first; custom     custom roles in Phase 14
                          permissions later       

  Business hours          Organization timezone   SLA phase
                          and configurable        
                          schedule                

  Data retention          Define per data type    Before production
                          and legal requirements  
  -----------------------------------------------------------------------

### Production approval gates

- **Q-016 — AI data retention:** Build configurable retention and deletion
  architecture. Do not use real customer data with external AI providers
  until the project owner approves retention periods, deletion
  requirements, and applicable privacy policy.
- **Q-021 — Analytics definitions:** Every metric must have a documented
  formula, calculation logic, timezone/boundary rules, inclusion and
  exclusion behavior, and automated tests. Obtain approval of final
  metric definitions before treating production reporting as
  authoritative.
- **Q-025 — Data lifecycle and legal market:** Build configurable
  retention, export, deletion, and audit lifecycle capabilities. Do not
  assume a jurisdiction, legal policy, or retention period. Obtain
  project-owner approval for the target market and applicable policies
  before production use.

These gates constrain production use and policy values; they do not
remove the related architecture or features from the 15-phase scope.

------------------------------------------------------------------------

## 20. Recommended First Milestone

The first milestone should be deliberately small.

**Milestone 1: A reproducible development foundation**

Deliver:

-   npm-workspaces monorepo.
-   Next.js web app.
-   NestJS API.
-   PostgreSQL and Prisma connection.
-   Redis connection.
-   Docker Compose.
-   Environment validation.
-   API health/readiness endpoints.
-   Basic web page confirming API connectivity.
-   Lint, typecheck, test, and build scripts.
-   GitHub Actions baseline.
-   Setup documentation.

Do not implement authentication, tickets, AI, billing, or the full
dashboard in this milestone. First prove that the repository structure,
local environment, and development workflow are stable.

------------------------------------------------------------------------


## 21. Complete Project Capabilities

The following capabilities are included in the complete HelpFlow project
scope and mapped to the authoritative 15-phase roadmap in Section 12.
They may be sequenced after their foundations, but must not be silently
omitted. Each feature still requires its phase-level design, integration,
security review, testing, and approval gates. Provider-dependent features
must use an available official integration; privacy-sensitive features
must satisfy the applicable approval gates.

### 21.1 Multi-Channel Customer Support

Bring supported customer channels into one organization-scoped inbox.

Potential channels:
- Website chat widget (first channel)
- Email conversations
- WhatsApp Business integration, subject to provider approval and regional availability
- Additional messaging channels only when a reliable official integration is available

Expected behavior:
- Normalize inbound messages into a common conversation model.
- Preserve channel identity, delivery state, and provider references.
- Support channel-specific message limitations and attachments.
- Verify inbound provider webhooks and deduplicate events.
- Keep credentials isolated per organization and encrypted at rest.
- Provide channel connection status, error logs, and reconnect guidance.

### 21.2 Advanced AI Support

Extend agent-assist AI with carefully controlled automation.

- **AI auto-reply:** Automatically answer only organization-approved, low-risk topics.
- **Confidence and policy gates:** Require human handoff when evidence is weak, the topic is sensitive, or the configured threshold is not met.
- **Sentiment analysis:** Detect possible frustration or urgency and suggest priority changes; do not treat model sentiment as a definitive fact.
- **Conversation summary:** Produce concise summaries and handoff notes for long conversations.
- **Intent detection:** Identify the customer's likely reason for contacting support.
- **Smart classification:** Suggest category, tags, and priority.
- **Language detection and translation:** Help agents support customers in multiple languages.
- **Knowledge gap detection:** Identify repeated questions that approved articles do not answer.
- **Knowledge article drafting:** Suggest draft articles from resolved conversations for human review.
- **Similar issue suggestions:** Find related historical tickets within the same organization.

All AI features must respect tenant isolation, article visibility, retention settings, usage limits, and organization-level controls. AI-generated content must be identifiable and reviewable. Auto-reply must be disabled by default until its safety and quality have been evaluated.

### 21.3 Visual Workflow Builder

Provide an interface for authorized users to create automation without writing code.

Workflow building blocks:
- Triggers: new conversation, new message, ticket created/updated, assignment changed, SLA warning/breach.
- Conditions: channel, language, priority, tags, customer segment, team, business hours, or approved custom fields.
- Actions: assign team/agent, update priority, add/remove tag, create ticket, notify a supervisor, or send an approved response.

Professional workflow capabilities:
- Draft, validate, publish, pause, and version workflows.
- Show a readable execution history.
- Explain failed conditions and failed actions.
- Prevent loops, duplicate execution, and excessive action chains.
- Provide a test/dry-run mode before activation.
- Enforce organization permissions and usage limits.

Start with a small supported set of nodes. Do not build a general-purpose programming language.

### 21.4 Smart Routing and Workforce Management

- Round-robin assignment.
- Least-active or capacity-aware assignment.
- Skill-based routing.
- Language-based routing.
- Team, channel, priority, and business-hours routing.
- Agent availability and maximum active workload.
- Fallback queues and supervisor override.
- Assignment history and routing explanation.

Routing decisions must be deterministic where possible, auditable, and safe when no eligible agent is available.

### 21.5 Advanced Team Collaboration

- Agent presence and availability states.
- Typing indicators and message read state where appropriate.
- Internal notes and @mentions.
- Collision detection when multiple agents are viewing or replying to one conversation.
- Temporary conversation ownership or reply locks with expiry.
- Team handoff and supervisor escalation.
- Shared saved inbox views.
- Internal conversation timeline and audit events.

Do not expose private notes, internal mentions, or agent-only metadata to customers.

### 21.6 Customer Experience and Self-Service

- Branded public help center.
- Customer-facing conversation history where enabled.
- Customer satisfaction surveys (CSAT).
- Optional post-resolution feedback and reason codes.
- Suggested articles before a customer submits a new request.
- Multilingual help-center content.
- Customizable widget appearance and welcome messages.
- Optional customer portal with secure identity verification.

### 21.7 Enterprise and Platform Capabilities

- Custom organization roles and fine-grained permissions.
- SSO for supported enterprise identity providers.
- Enforced MFA policies.
- Custom domains and organization branding.
- API keys with scopes, expiry, last-used metadata, and rotation.
- Signed outbound webhooks with delivery history and retry controls.
- Data export and organization deletion workflows.
- Configurable retention policies.
- Security event monitoring and audit-log search.
- Organization-level integration management.
- Optional IP restrictions or session policies where deployment architecture supports them.

These features require security, privacy, operational, and
provider-compatibility review in their mapped phases before production
use.

### 21.8 Advanced Analytics and AI Insights

- CSAT trends and response rates.
- First response and resolution time distributions.
- SLA compliance by team, channel, and priority.
- Backlog age and workload distribution.
- Reopen and escalation rates.
- Topic and intent trends.
- AI-assisted summaries of selected reports.
- Knowledge-base search failures and content gaps.
- Conversation-volume anomaly alerts.
- Forecasting of support volume only after sufficient historical data exists.

Every metric must have a documented definition, timezone rule, inclusion/exclusion policy, and permission boundary. Predictions must be labelled as estimates, not facts.

### 21.9 SaaS Growth and Monetization

- Feature entitlements by subscription plan.
- Seat, channel, conversation, storage, and AI usage metering.
- Usage warnings and configurable limits.
- Trial lifecycle and plan comparison.
- Upgrade/downgrade proration behavior as supported by the chosen payment provider.
- Coupons or promotional entitlements if the business model requires them.
- Invoice and payment history.
- Failed-payment recovery and subscription grace periods.
- Platform-level subscription and organization management.

Do not choose pricing or promise plan limits until infrastructure costs and target customers have been evaluated.

### 21.10 Consent-Based Co-Browsing

A later-stage feature may let an agent guide a customer through a website session.

Requirements:
- Explicit customer consent before a session starts.
- Clear start/stop controls and visible session status.
- Mask passwords, payment fields, and other sensitive inputs.
- Never capture credentials or payment card details.
- Restrict access to the relevant customer conversation and authorized agent.
- Record consent and session audit events.
- Review privacy and legal requirements for the target market.

Co-browsing is included in the Phase 14 project scope and must not be
enabled for production until consent, privacy, and legal requirements
for the approved target market are reviewed.

---

## 22. Professional Portfolio Quality Bar

HelpFlow should be presented as a real product with evidence of engineering quality, not just a large feature checklist.

### Product polish
- Consistent brand identity, typography, spacing, icons, and interaction patterns.
- Professional marketing website, pricing page, documentation/help center, and product dashboard.
- Responsive layouts for desktop, tablet, and mobile.
- Accessible keyboard navigation, labels, contrast, and focus states.
- Polished loading, empty, error, offline, and success states.
- Useful onboarding, demo data, and contextual help.
- No dead buttons, fake charts, or screens that only display hard-coded data.

### Engineering evidence
- Clear modular boundaries and documented architecture decisions.
- Database ER diagram and tenant-isolation explanation.
- OpenAPI documentation with realistic examples.
- Automated unit, integration, security, and end-to-end tests.
- CI checks and reproducible local setup.
- Structured logging, error monitoring, and operational runbooks.
- Backup and restore verification.
- Measured performance results with test conditions documented.
- Dependency and secret-management practices.
- Known limitations and trade-offs documented honestly.

### Portfolio presentation
- Live demo with a safe seeded demo organization.
- Separate demo accounts for organization owner, agent, and customer where useful.
- Short recorded walkthrough showing complete user journeys.
- Screenshots of the most important workflows.
- Architecture and database diagrams.
- README setup instructions that a reviewer can follow.
- A concise case study describing the problem, architecture, key challenges, decisions, testing, and lessons learned.
- Resume bullets based on features actually completed and evidence actually measured.

Do not claim enterprise compliance, production scale, uptime, or performance without supporting evidence.

---

## 23. Feature-to-Phase Mapping for the Complete Scope

This mapping assigns the capabilities in Section 21 to the
authoritative phases in Section 12. It does not create a second roadmap
or make these capabilities optional.

### Phase 05 and Phase 13 — Channels and widget
- Phase 05: Website widget customization, welcome messages, safe widget
  behavior, and customer messaging experience.
- Phase 13: Email and approved official messaging channels, normalized
  conversations, verified provider webhooks, retries, and diagnostics.

### Phase 06 — Help center and self-service
- Public help center enhancements, multilingual articles, suggested
  articles, and customer-facing self-service. Published public content is
  served from HelpFlow-hosted organization-slug URLs; private/draft content
  requires authorized organization membership. Article Markdown is rendered
  as escaped React text and safe links, never inserted as raw HTML.

### Phase 07 — Advanced AI support
- AI auto-reply with strict policy gates; sentiment/intent signals;
  language detection/translation; knowledge gap detection; article
  drafting; and similar-issue suggestions.

### Phase 08 — Visual automation
- Visual workflow builder with supported triggers, conditions/actions,
  dry-run, versioning, execution history, failure recovery, and loop
  prevention.

### Phase 09 — Advanced routing and workforce management
- Capacity-aware, round-robin, skill/language-based routing, workload
  limits, fallback queues, supervisor override, and routing explanations.

### Phase 10 — Advanced collaboration
- Presence, read/typing state, mentions, collision detection, reply
  locks, team handoff, saved views, and collaboration audit events.

### Phase 11 — Advanced analytics and customer satisfaction
- CSAT, response/resolution distributions, SLA and workload breakdowns,
  trends, knowledge gaps, anomaly alerts, and estimates clearly labelled
  as estimates.

### Phase 12 — SaaS growth and monetization
- Entitlements, metering, warnings/limits, trials, plan changes,
  provider-supported proration, invoices, payment recovery, and grace
  periods.

### Phase 14 — Enterprise and platform capabilities
- Custom roles, SSO, enforced MFA, branding/domains, API keys, signed
  webhooks, data export/deletion, retention, audit search, integration
  management, supported session/IP policies, and consent-based
  co-browsing.

### Phase 15 — Production evidence and release readiness
- Verify the full feature scope with security, privacy, integration,
  performance, deployment, restore, and operational checks. Do not claim
  production scale, compliance, or uptime without evidence.

The original capability details remain the requirements source:

### Phase 13 — Multi-channel integration requirements
- Email channel.
- One additional official messaging channel selected by product approval.
- Unified conversation normalization.
- Provider webhook verification, retries, and delivery diagnostics.

### Phase 07 — Advanced AI implementation notes
- AI auto-reply with strict policy gates.
- Sentiment and intent signals.
- Language detection and translation.
- Knowledge gap detection and article drafting.
- Evaluation and monitoring of answer quality and cost.

### Phase 08 and Phase 09 — Automation and routing implementation notes
- Workflow builder with a limited set of triggers, conditions, and actions.
- Dry-run and versioning.
- Capacity-aware and skill-based routing.
- Execution history, failure recovery, and loop prevention.

### Phase 14 — Enterprise implementation notes
- Custom roles and advanced permission policies.
- SSO and enforced MFA where supported.
- Custom domains and branding.
- Advanced audit search, data export, and retention controls.
- API key and webhook management.

### Phases 06, 11, and 14 — Customer experience implementation notes
- Public help center enhancements.
- Customer portal and CSAT.
- Advanced reporting and AI-assisted insights.
- Consent-based co-browsing after required privacy review.

---

## Closing

HelpFlow should demonstrate the ability to design, build, test, secure,
and operate a complete SaaS product. Its strongest portfolio qualities
will be correct multi-tenant architecture, reliable real-time messaging,
well-designed backend modules, AI grounded in authorized knowledge,
meaningful automated tests, and a production deployment that can be
demonstrated and explained.

**This document defines the complete project scope, including all
advanced capabilities mapped to the authoritative 15 phases.** Phase
implementation still requires explicit project-owner authorization, and
the production approval gates in this document remain mandatory.
