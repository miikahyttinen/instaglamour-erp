# TASK-067: Offers have no lineup (API)

- **owner:** backend
- **status:** todo
- **spec:** docs/api-contract.md "Offers have no lineup (owner request 2026-12-08)"
- **depends on:** none

## Acceptance criteria
- [ ] `lineup` removed from `OfferDetail` and `PublicOffer` (incl. `preview`); POST/PATCH offers ignore `lineup` (no error, not stored/changed). Offer history no longer records lineup changes.
- [ ] No migration that drops or alters the column/data. Seed/import keeps accepting offer `lineup` (stored as before, not exposed); README note.
- [ ] Tests (synthetic data): shapes without `lineup`, POST/PATCH with `lineup` ignored and existing stored value untouched, public offer without lineup, import still valid. Full suite + lint pass.
