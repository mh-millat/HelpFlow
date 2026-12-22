# Phase 05 messaging and live chat

Phase 05 builds on Phase 04 `Conversation` and `TicketReply`. It does not create a second message history table. The Phase 05 schema change adds a client message UUID for retry deduplication and nullable delivery/read timestamps. Message history can be fetched in stable ascending `(createdAt, id)` cursor pages from the ticket reply endpoints. Customer history filters to `PUBLIC` replies; staff reads still follow the established role and assignment scope.

## Durable API additions

- `GET /api/v1/organizations/:organizationId/tickets/:ticketId/replies?after=<reply UUID>&limit=50` lists a cursor page after an authorized ticket check. `limit` is 1–100. Viewers can read; Agents and Supervisors only read assigned tickets; Owner/Admin can read all organization tickets.
- `GET /api/v1/organizations/:organizationId/customers/me/tickets/:ticketId/replies` uses the same page contract and returns public replies for the authenticated customer's own ticket only.
- Both staff and customer reply POST endpoints accept optional `clientMessageId` UUID. The database unique key is organization, ticket, author, and client message ID. Existing calls without a key continue to work.
- `POST .../tickets/:ticketId/replies/read` and `POST .../customers/me/tickets/:ticketId/replies/read` mark unread public replies from other authors read after rechecking the caller's ticket scope. Internal notes are not made customer-readable by this operation.

## Authenticated live delivery

The API uses the matching NestJS 12.7.3 Socket.IO adapter and Socket.IO 4.8.4 client. The gateway rejects handshakes without the configured `WEB_ORIGIN` and an active, unexpired HelpFlow session. It rate-limits connections in Redis, disconnects expired/revoked sessions, and permits ticket room joins only after checking current organization membership and ticket scope. Agents/Supervisors must be assigned; Customers must own the linked customer record. Viewers and organization managers can join the staff audience.

Reply writes still use the authenticated HTTP API and PostgreSQL transaction. After a public reply is persisted, the gateway emits a small event containing ticket/reply IDs and visibility; clients re-fetch through the existing authorization-checked API. Internal-note events go only to the staff room. The staff inbox and authenticated customer ticket view reconnect and display connection status. This avoids sending message bodies or private data through room broadcasts.

The anonymous website widget is not implemented. Q-011 requires verified organization-domain allowlisting, expiring scoped anonymous sessions, and abuse controls before production widget activation. Do not treat the authenticated customer portal as the anonymous widget.

## Secure ticket attachments

The approved attachment policy allows PDF, PNG, JPG, JPEG, WEBP, and UTF-8 TXT; the API enforces 10 MiB per file and 25 MiB per reply. Uploads validate MIME plus file signatures, store only in the configured private S3-compatible bucket, create a quarantined database record, and send bytes through the configurable ClamAV INSTREAM adapter. Only a clean verdict moves the object into the clean keyspace and makes its metadata downloadable. Storage/scanner failures reject the upload; infected or failed objects are not exposed. Both staff and the customer portal use authenticated, tenant/ticket-scoped API downloads. No public object URL is returned.

Set `MALWARE_SCANNER_PROVIDER=clamav`, `MALWARE_SCANNER_HOST`, and optionally `MALWARE_SCANNER_PORT` in a trusted private network. Uploads fail closed if scanning or private storage is unavailable. Configure bucket permissions to allow the API to put/copy/get/delete objects while denying public access. Real object storage and antivirus service integration are not verified in this environment.

The database/Redis Socket.IO integration test verifies valid sessions, wrong-origin rejection, cross-tenant room denial, persisted public reply delivery to staff/customer, and exclusion of internal notes from the customer room. Browser-level reconnect/accessibility review and the anonymous widget/session flow remain unverified.
