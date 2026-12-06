# TASK-203: Producer counts table on the Keikat page

- **owner:** ui
- **status:** todo
- **spec:** docs/api-contract.md "Producer counts per quarter (owner request 2026-12-06)"
- **depends on:** none (MSW mocks; real data via TASK-062)

## Acceptance criteria
- [ ] `YearEventTotals` type gets `producerCounts`; MSW mock computes it per the contract (SOLD, non-deleted, quarter by start date, active partners + inactive with events, name order).
- [ ] Keikat page year summary (`YearSummary` in `EventListPage.tsx`), below the stat tiles and the cancelled-count line: table "Tuottajat / Producer counts". Rows = partner name (looked up from reference `partners` by `partnerId`), columns Q1, Q2, Q3, Q4, "Yhteensä / Total"; last row "Yhteensä / Total" with `quarterTotals` + `grandTotal` (bold). Numbers right-aligned, tabular figures; zeros shown as 0.
- [ ] Uses existing table/section styles (same look as the hours totals table if there is one); FI + EN strings.
- [ ] Phone: fits 375 px without horizontal page scroll; no sideways scroll 600–1920 (existing e2e layout checks still pass; extend if the Keikat page is covered).
- [ ] Unit tests: rows/values rendered, totals row, unknown partnerId does not crash. e2e: table shows the producer of a created SOLD event in the right quarter (needs TASK-062; say if not run). Tests, lint, build pass. `docs/design.md` one line.

## Out of scope
Backend; filtering the table; clicking cells.
