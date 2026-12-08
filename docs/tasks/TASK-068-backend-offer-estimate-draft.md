# TASK-068: event-draft without price (offer price is an estimate)

- **owner:** backend
- **status:** todo
- **spec:** docs/api-contract.md "Offer price is an estimate (owner request 2026-12-08)"
- **depends on:** none

## Acceptance criteria
- [ ] `GET /api/offers/{id}/event-draft` returns `priceCents: null`; other fields unchanged.
- [ ] `POST /api/offers/{id}/convert` with a body and no `priceCents` → 400 `priceCents: REQUIRED` (same as POST /api/events; verify it already behaves so and add a test). Without a body: unchanged.
- [ ] Tests (synthetic data) + full suite + lint pass.
