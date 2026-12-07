# TASK-065: Partner.color + PATCH /api/people/{id}/partner

- **owner:** backend
- **status:** done
- **spec:** docs/api-contract.md "Partner colour badges (owner request 2026-12-07)"
- **depends on:** none

## Acceptance criteria
- [ ] Migration: nullable enum column `partner.color` (RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE, PINK, TEAL). `color` in Partner DTO and `Person.partner`.
- [ ] `PATCH /api/people/{id}/partner` `{ color }` exactly as specified (null clears; INVALID_VALUE; 404 without partner record; any role, inactive ok). Accountant caller → 403 via the existing guard (do not add it to the allowlist). Does not touch email/role/active.
- [ ] Seed/import: optional `color` per partner, applied on create and on re-run when present (document in seed README); `seed.example.json` gives Partner A/B/C… distinct colours.
- [ ] Tests (synthetic data): PATCH set/clear/invalid/404/403 accountant, DTO shape in /api/me, /api/reference, Person; seed applies colour on re-run. Full suite + lint pass.

## Out of scope
UI.
