# Phase 07 — AI Assistant and RAG

## Approved scope

Q-014 authorizes provider-independent LLM and embedding adapters, but no production provider, processing terms, retention period, or budget. The API uses an OpenAI-compatible HTTP contract as an adapter seam. It sends no content externally unless complete server-side provider settings are present and `AI_PROVIDER_APPROVED=true`. The secret API key is read only by the API process. No provider is configured in this workspace, so live inference, embeddings, and provider-specific compatibility are **NOT VERIFIED**.

Q-015 authorizes agent assist only. Customer-facing auto-reply is disabled in the API contract and has no route or UI control. Suggestions are visible to staff and require human review before use.

## Data and indexing

Phase 06 knowledge source extraction remains the durable input. The indexing worker splits extracted text into bounded overlapping chunks and stores chunk text with organization, article, and source file IDs. Chunks track `PENDING`, `INDEXING`, `INDEXED`, or `FAILED` embedding state, attempt count, and bounded failure detail. An optional 1536-dimension pgvector field and cosine HNSW index support similarity search. When the organization enables agent assist and provider processing is explicitly approved, pending source chunks are queued for embedding. Existing jobs are deduplicated by organization/source IDs, bounded to one embedding worker, and retried with exponential backoff.

The vector query applies an organization predicate and joins the source and article using tenant-composite keys. Staff retrieval allows only draft or published, non-archived articles that the staff knowledge permission already permits. Public retrieval, where used, is restricted to published, public, non-archived articles. There is no customer-facing AI endpoint.

## API and controls

`/api/v1/organizations/:organizationId/ai` provides staff sessions, messages, config, usage summaries, and session deletion. Owner/Admin can enable agent assist, set the minimum cosine similarity, and set a per-staff hourly request limit. Owner/Admin/Supervisor/Agent can use it; Viewer and Customer cannot. Sessions are scoped to the organization and owning staff user. Deleting a session removes its messages. Optional `AI_SESSION_RETENTION_DAYS` and `AI_USAGE_RETENTION_DAYS` prune stale sessions and usage metadata when that user opens the session list or creates a session; no retention periods are configured by default.

Answers use only retrieved evidence, require JSON output with citations to returned chunk IDs, reject unknown citations or malformed output, and return a safe fallback when retrieval confidence is below the organization threshold. Retrieved text and conversation history are labeled untrusted in the system prompt. Provider errors and keys are not returned to clients. Redis rate limiting fails closed. Usage records store provider/model, token counts, latency, and success only; session messages are retained as the user-visible conversation history.

## Configuration

Configure `AI_PROVIDER`, `AI_API_BASE_URL`, `AI_API_KEY`, `AI_CHAT_MODEL`, and `AI_EMBEDDING_MODEL` together on the API server. Set `AI_PROVIDER_APPROVED=true` only after provider processing and retention have approval. The current provider adapter expects 1536-dimensional embeddings. `AI_SESSION_RETENTION_DAYS` and `AI_USAGE_RETENTION_DAYS` are optional and must be set only to approved positive periods. Never place the API key in a `NEXT_PUBLIC_` variable or web configuration.

## Verification limits

API tests passed (83 passed, 3 skipped) and web tests passed (2). API/web TypeScript, ESLint, formatting, Prisma validation/generation, and API production build passed. Tests cover chunking, tenant-scoped vector query predicates, public/private retrieval policy, citation validation, prompt-injection framing, provider error sanitization, embedding index success/failure state, role permissions, retention pruning, and session ownership. Web production build compiled but Next.js failed to launch its TypeScript subprocess (`spawn EPERM`). Local PostgreSQL and Redis checks failed on ports 5432 and 6379. Provider, Redis, PostgreSQL/pgvector, migration, and browser integrations are **NOT VERIFIED**; no AI provider credentials are configured. See `TASK.md` for task statuses.
