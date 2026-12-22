# Phase 03 customer management

Customer records and contact points are owned by one organization. Identical email addresses or phone numbers in separate organizations remain separate records. Customer merge is deferred under approved decision Q-007.

## API

All endpoints require an active HelpFlow session and membership in the organization in the path. The organization guard resolves membership and permissions on every request; services also include the authorized organization ID in every customer query and mutation.

- `GET /api/v1/organizations/:organizationId/customers?q=&contactKind=&contact=&cursor=&limit=` searches name, company, email, and phone. Results use stable UUID cursor pagination with a maximum page size of 100.
- `POST /api/v1/organizations/:organizationId/customers` creates a profile with optional contacts, tags, and internal notes.
- `GET /api/v1/organizations/:organizationId/customers/:customerId` returns a profile and explicit anonymous identity links.
- `PATCH /api/v1/organizations/:organizationId/customers/:customerId` updates profile fields and replaces contact points when supplied.
- `DELETE /api/v1/organizations/:organizationId/customers/:customerId` deletes the profile and dependent customer contact/history records. Owner and Admin only.
- `GET /api/v1/organizations/:organizationId/customers/:customerId/history` returns persisted customer history events. It is ready for Phase 04 conversation and ticket references; those models and workflows are not part of Phase 03.
- `POST /api/v1/organizations/:organizationId/customers/:customerId/identity-links` explicitly links an anonymous identity and atomically records an `IDENTITY_LINKED` history event. Each anonymous ID is unique within its organization.
- `GET|POST|PATCH /api/v1/organizations/:organizationId/customers/me` lets a `CUSTOMER` membership access or create/update only its own linked profile. `GET .../customers/me/history` returns that profile's permitted support-history events.

## Permission boundary

The existing six-role policy is enforced by `OrganizationGuard`: Owner and Admin can read, create, update, link identities, and delete customer records; Viewer can read only. Supervisor and Agent do not receive unassigned organization-wide customer-directory access because team/resource assignment scope does not exist yet. Customer retains only `customer.self`, scoped through the composite organization/membership foreign key to one linked profile; self APIs omit internal notes and do not accept customer IDs.

Supervisor/Agent customer access remains unavailable until authorized assignment scope exists; no Phase 10 team or assignment feature is introduced here.

## Data safety

Customer detail, history, update, delete, and identity-link operations first scope by both customer ID and organization ID. Database composite foreign keys prevent history and identity-link rows from referencing a customer under a different organization. Contact values are normalized for duplicate matching within the customer. Search filters remain inside the organization predicate. Input DTOs reject unknown keys, bound fields and page sizes, and validate IDs.

The history endpoint currently returns explicit identity-link events only. Conversation and ticket history will populate this seam when those Phase 04 resources exist.
