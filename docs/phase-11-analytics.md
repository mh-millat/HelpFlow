# Phase 11 — Analytics and Reporting

## Implemented baseline

`GET /api/v1/organizations/:organizationId/analytics/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` returns a tenant-scoped ticket and SLA summary. The API resolves date boundaries at midnight in the organization timezone from its SLA settings (UTC when no settings exist), includes both requested local dates, and rejects ranges longer than 31 days or ranges over 10,000 tickets. The date predicate uses the ticket creation index. Analytics is available to Owner, Admin, Supervisor, and Viewer memberships.

The current dashboard reads the API and displays metrics, a daily created/resolved series, filters, loading, empty, and error states. The source does not embed sample metrics.

## Metric definitions

| Metric                 | Definition                                                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Created tickets        | Tickets created in the selected organization-local date window.                                                                                 |
| Currently resolved     | Selected-window tickets whose current status is `RESOLVED` when queried.                                                                        |
| Open at query time     | Selected-window tickets whose current status is not `RESOLVED` when queried.                                                                    |
| Breached SLA           | Selected-window tracked tickets whose current SLA state is `BREACHED` when queried.                                                             |
| Average first response | Mean elapsed UTC minutes from ticket creation to the recorded first public response, for selected-window tracked tickets with a response.       |
| Average resolution     | Mean elapsed UTC minutes from ticket creation to the current SLA `resolvedAt`, for selected-window tracked tickets with a resolution timestamp. |
| Daily created          | Tickets created on each selected organization-local calendar date.                                                                              |
| Daily resolved         | Selected-window tickets whose SLA `resolvedAt` falls on each organization-local calendar date.                                                  |
| CSAT responses         | Count of rated tickets whose current SLA `resolvedAt` is in the selected local-date interval; a rating can be submitted after resolution.       |
| Average CSAT score     | Arithmetic mean of the 1-to-5 scores for tickets resolved in the interval, rounded to two decimals.                                             |
| Positive CSAT          | Count of ratings scored 4 or 5 for tickets resolved in the interval.                                                                            |
| CSAT response rate     | Rated tickets divided by tracked tickets with current `resolvedAt` in the interval, times 100; null when there are no eligible resolutions.     |
| Daily CSAT trend       | Response count and mean rating grouped by the organization's local date of current `resolvedAt`.                                                |

These are elapsed minutes, not business minutes. The current SLA schema stores one first-response and current resolution timestamp; reopen cycles can replace current resolution state, so historical resolution-cycle analytics are not represented. A missing denominator returns `null`, rendered as “No data.” The API rejects oversized windows instead of silently truncating results.

Each resolved ticket accepts at most one authenticated customer rating. The response-rate denominator includes tracked tickets with a current SLA resolution timestamp in the selected interval; tickets without SLA records are excluded. This added definition remains non-authoritative until reviewed under Q-021. Raw comments are omitted from analytics responses.

## Evidence and limitations

- Focused API unit tests cover UTC and Asia/Dhaka boundaries, a New York daylight-saving boundary, invalid dates, tenant query scope, formulas, and daily buckets: 3 passed using Vitest threads.
- API TypeScript check passed after the analytics implementation.
- The default Vitest process pool failed to spawn (`EPERM`); thread-pool execution passed. PostgreSQL query plans/isolation and production metric owner review are not verified. No performance target or authoritative KPI claim is made.
- Web lint/type/build and browser review must be recorded separately after execution. No export capability is included; advanced exports remain deferred by Q-021.
