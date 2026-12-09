# TASK-071: Manual hot-day marks (override)

- **owner:** backend
- **status:** todo
- **spec:** docs/api-contract.md "Manual hot-day marks (owner request 2026-12-09)"
- **depends on:** none

## Acceptance criteria
- [ ] Migration: `hot_day_mark` table (date PK, hot, set_by → partner, set_at). Additive only.
- [ ] `PUT /api/hot-days/{date}`, `DELETE /api/hot-days/{date}`, `GET /api/hot-days/marks` as specified; accountant 403 (not on allowlist).
- [ ] `GET /api/hot-days` applies marks for both kinds: forced-hot dates listed with `source: MANUAL` and their real count (even 0), forced-not-hot dates omitted, others `source: AUTO`. Still efficient (grouped count + one marks query).
- [ ] Tests (synthetic data): mark hot below threshold, mark not-hot above threshold, delete restores auto, both kinds, idempotent delete, validation, accountant 403, setBy = caller. Full suite + lint pass. README section.
