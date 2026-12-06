# TASK-062: yearSummary.producerCounts (events per producer per quarter)

- **owner:** backend
- **status:** done
- **spec:** docs/api-contract.md "Producer counts per quarter (owner request 2026-12-06)"
- **depends on:** none

## Acceptance criteria
- [ ] `producerCounts` added to the year events totals, so it appears in `GET /api/events` `yearSummary` and in the `events` object of `GET /api/years/{year}`, exactly as specified.
- [ ] Only non-deleted SOLD events of the year count; quarter from the start date in Europe/Helsinki (an event starting 1 Apr 00:30 Helsinki time is Q2). List filters (status, when, seller, producer, q, deleted) do not change it.
- [ ] Rows: all active partners (zeros included) + inactive partners with ≥ 1 counted event; ordered by partner name ascending. `total`, `quarterTotals`, `grandTotal` correct; `grandTotal` = `eventCount`.
- [ ] No N+1 (one grouped query or reuse the events already loaded for the summary).
- [ ] Tests (synthetic data only: "Partner A", "Partner B"…): quarter boundaries incl. time zone, cancelled/deleted excluded, filters ignored, inactive partner with/without events, totals. Backend tests + lint pass.

## Out of scope
UI; any other summary fields.
