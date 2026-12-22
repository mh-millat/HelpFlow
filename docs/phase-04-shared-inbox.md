# Phase 04 shared inbox and ticket management

## Data model

- A ticket belongs to exactly one organization and one Phase 03 customer. Tenant-composite foreign keys protect customer, tag, assignment, conversation, event, and reply relationships.
- A ticket may be standalone or linked to one conversation. A conversation can be linked to at most one ticket. Customer portal submission creates the conversation and ticket atomically; staff can create a standalone ticket or convert an existing unlinked conversation. Conversion uses the conversation's customer and rejects another organization or an already-ticketed conversation.
- Tickets use `OPEN`, `PENDING`, and `RESOLVED`, with `LOW`, `NORMAL`, `HIGH`, and `URGENT` priority and the fixed category enum. The backend permits Open → Pending/Resolved, Pending → Open/Resolved, and Resolved → Open.
- Organization-owned support tags are assigned through tenant-scoped join rows. Owner/Admin create and delete tags; support members can apply existing tags to tickets within their work scope.
- `TicketReply` persists customer-visible `PUBLIC` replies separately from `INTERNAL` notes. Customer APIs filter replies to `PUBLIC`; they never serialize internal notes or staff activity events.
- Ticket events and customer history updates commit with ticket, status, assignment, and reply changes. Phase 05 extends the same `TicketReply` store with client idempotency keys and delivery/read timestamps; replies remain durable in PostgreSQL.

## API and authorization

Endpoints are under `/api/v1/organizations/:organizationId`. Every request passes the session and membership guard. Services repeat tenant scope in customer, ticket, tag, cursor, assignee, and customer-self lookups.

- `GET /tickets` supports title/customer/description search, status, priority, category, assignee, allowlisted sort field/order, and UUID cursor pagination (max 100).
- `POST /tickets` accepts a customer ID for standalone creation or a conversation ID for one-time conversation conversion. `GET /tickets/:ticketId`, `PATCH /tickets/:ticketId`, `PATCH /tickets/:ticketId/assignment`, and `POST /tickets/:ticketId/replies` implement remaining staff workflows.
- `GET|POST /tickets/tags` and `DELETE /tickets/tags/:tagId` manage organization tags.
- `GET|POST /customers/me/tickets`, `GET /customers/me/tickets/:ticketId`, and `POST /customers/me/tickets/:ticketId/replies` are restricted by the Customer's linked Phase 03 profile. These endpoints expose only that customer's tickets and public replies.

Owner/Admin can access all organization tickets, create tickets for organization customers, update, resolve, assign to active Agents/Supervisors, and manage tags. Viewer can read the organization inbox but cannot change tickets. Supervisor and Agent reads and updates are restricted to tickets assigned to their own membership; Supervisor can assign/reassign within that scope, while Agent cannot assign. Because team/resource assignment models do not exist yet, direct creation for another customer is limited to Owner/Admin; customers can submit their own ticket. Customer role cannot call staff inbox routes.

## Customer visibility and transition policy

Internal notes use the same durable reply thread with `INTERNAL` visibility and are excluded in all customer list/detail/reply responses. Customers may submit tickets, see status and public replies for their own tickets, and post public replies. They cannot assign tickets, set priority/category, or add internal content.

Status validation is server-side. Invalid transitions return `400`; ticket updates use a conditional status write and commit the event in the same transaction, returning `409` if another update won the race. A customer reply to a resolved ticket reopens it. Assignment targets must be active Agent/Supervisor memberships in the same organization. Database foreign keys remove assignments when a member leaves without deleting the ticket.

## Phase boundary

This phase provides HTTP persistence for conversations and replies. See [Phase 05 messaging](phase-05-realtime-messaging.md) for the additional message history API and current real-time implementation status.
