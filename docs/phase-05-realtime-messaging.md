# Phase 05 messaging and live chat

Phase 05 builds on Phase 04 `Conversation` and `TicketReply`. It does not create a second message history table. The Phase 05 schema change adds a client message UUID for retry deduplication and nullable delivery/read timestamps. Message history can be fetched in stable ascending `(createdAt, id)` cursor pages from the ticket reply endpoints. Customer history filters to `PUBLIC` replies; staff reads still follow the established role and assignment scope.

## Durable API additions

- `GET /api/v1/organizations/:organizationId/tickets/:ticketId/replies?after=<reply UUID>&limit=50` lists a cursor page after an authorized ticket check. `limit` is 1–100. Viewers can read; Agents and Supervisors only read assigned tickets; Owner/Admin can read all organization tickets.
- `GET /api/v1/organizations/:organizationId/customers/me/tickets/:ticketId/replies` uses the same page contract and returns public replies for the authenticated customer's own ticket only.
- Both staff and customer reply POST endpoints accept optional `clientMessageId` UUID. The database unique key is organization, ticket, author, and client message ID. Existing calls without a key continue to work.
- `POST .../tickets/:ticketId/replies/read` and `POST .../customers/me/tickets/:ticketId/replies/read` mark unread public replies from other authors read after rechecking the caller's ticket scope. Internal notes are not made customer-readable by this operation.

## Live delivery and widget status

Socket.IO server/client dependencies are not present in the checked-out workspaces. The local npm cache has no response for `@nestjs/platform-socket.io`, and registry access is unavailable (`ENOTCACHED`); an elevated install attempt also exited without installing packages. Therefore this checkout does not claim to provide WebSocket delivery, socket acknowledgements/broadcasts, reconnect recovery, origin-allowlisted anonymous widget sessions, or a live chat UI. No polling shim or fake real-time UI is presented as complete. The approved decisions still require an organization origin allowlist before widget activation, expiring scoped anonymous sessions, and abuse controls.

## Secure ticket attachments

The approved attachment policy allows PDF, PNG, JPG, JPEG, WEBP, and UTF-8 TXT; the API enforces 10 MiB per file and 25 MiB per reply. Uploads validate MIME plus file signatures, store only in the configured private S3-compatible bucket, create a quarantined database record, and send bytes through the configurable ClamAV INSTREAM adapter. Only a clean verdict moves the object into the clean keyspace and makes its metadata downloadable. Storage/scanner failures reject the upload; infected or failed objects are not exposed. Both staff and the customer portal use authenticated, tenant/ticket-scoped API downloads. No public object URL is returned.

Set `MALWARE_SCANNER_PROVIDER=clamav`, `MALWARE_SCANNER_HOST`, and optionally `MALWARE_SCANNER_PORT` in a trusted private network. Uploads fail closed if scanning or private storage is unavailable. Configure bucket permissions to allow the API to put/copy/get/delete objects while denying public access. Real object storage and antivirus service integration are not verified in this environment.

To complete real-time delivery, install the approved Socket.IO packages, authenticate handshakes against active HelpFlow sessions, authorize every conversation join and send against the same organization/ticket/assignment/customer scopes described above, persist before broadcasting, and use Redis-backed rate limits. Then add browser and cross-tenant socket tests before enabling the widget.
