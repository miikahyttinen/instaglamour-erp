# TASK-070: Hot days count gigs instead of offers

- **owner:** backend
- **status:** todo
- **spec:** docs/api-contract.md "Hot days count gigs, not offers (owner request 2026-12-09)"
- **depends on:** none

## Acceptance criteria
- [ ] `GET /api/hot-days` counts non-deleted SOLD events by `startDate` (≥ `HOT_DAY_MIN_EVENTS` = 3); offers not counted; response `[{ date, eventCount }]`. Validation and access unchanged. One grouped query.
- [ ] Tests updated (synthetic data): 2 vs 3 sold gigs, cancelled/deleted not counted, offers on the date don't count, multi-day gig counts on its start date only, range/validation/accountant as before. Full suite + lint pass. README section updated.
