# Local portfolio demo walkthrough

This walkthrough uses the local development stack and fictional data. It does not require an external email, AI, payment, or messaging provider. It is a guided demo script, not a browser acceptance result.

## Prepare the demo

1. Follow [local development setup](local-development.md), then start the API and web app.
2. Register an Owner account at `/register`. Open the local email sink described in the setup guide and use the verification link.
3. Sign in and create a demo organization from `/workspace`. Use a fictional organization name and addresses.
4. Create a fictional customer profile at `/customers`.
5. Invite two staff accounts as Agents from `/workspace`. Accept each invitation using the local email sink and a separate browser profile so the roles remain clear.
6. Create a support team at `/teams` and add both Agents.

## Demonstrate support operations

1. At `/sla`, set the organization timezone and weekly hours. Create a basic SLA policy and select the support team, allowed ticket channels/priorities, and business-hours routing rule.
2. At `/inbox`, create a ticket for the fictional customer. Open `/sla` and route the ticket. Show the assignment and routing explanation in the ticket history.
3. Sign in as the assigned Agent in one browser profile. Open the ticket, add an internal note, and mention the second Agent. Show that the private note is not part of the customer-visible reply stream.
4. Hand off the ticket to the second team member using a structured reason. Show the destination and reason in the ticket history.
5. Save a shared inbox view, apply it, and show the updated list.
6. Open `/analytics` to show the selected date range, organization-local timezone, and metric definitions. Metrics follow the documented Q-021 baseline and are not a production workload claim.

## Demo boundaries

Use fictional customer details only. The local email sink contains bearer links and must stay local. Keep SSO, production mail, live chat, attachments without configured private storage/scanning, payment, provider-backed AI, and custom-host features out of the walkthrough unless their approved services are provisioned. The current repository has not passed live database migration, browser accessibility, or production deployment acceptance.

## Cleanup

Sign out of each browser profile. Leave local data in place for repeat demos; do not use destructive database or volume cleanup unless the operator explicitly intends to remove local demo data.
