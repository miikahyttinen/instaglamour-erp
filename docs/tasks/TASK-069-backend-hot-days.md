# TASK-069: GET /api/hot-days

- **owner:** backend
- **status:** todo
- **spec:** docs/api-contract.md "Hot days (owner request 2026-12-08)"
- **depends on:** none

## Acceptance criteria
- [ ] `GET /api/hot-days?from&to` exactly as specified: non-deleted offers of any status grouped by `eventDate`, only dates with count ≥ `HOT_DAY_MIN_OFFERS` (3), ascending; one grouped query; validation (required, valid date, from ≤ to, ≤ 400 days). Accountant → 403 (not on the allowlist).
- [ ] Tests (synthetic data): 2 vs 3 offers, deleted offer not counted, lost/won/expired counted, range boundaries inclusive, validation errors, accountant 403. Full suite + lint pass.
