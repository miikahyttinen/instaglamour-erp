# TASK-066: Musician roles as data (role configuration)

- **owner:** backend
- **status:** done
- **spec:** docs/api-contract.md "Role configuration — musician roles become data (owner request 2026-12-07)"
- **depends on:** none

## Acceptance criteria
- [ ] Migration: `musician_role` table seeded with the 13 current person roles (current keys, FI/EN labels from `frontend/src/i18n/fi.ts` / `en.ts`, current order, active). Columns that store a musician role (cost line type, lineup line type, person roles, and any other) move from the Postgres enum to a form that accepts configured keys (e.g. text validated in app, or FK for musician roles) — your design, but **all existing data is preserved unchanged** and the migration is additive/reversible-safe (no data loss; test it on a copy of a populated DB via the migration test pattern).
- [ ] `PERSON_ROLES` / `MUSICIAN_ROLES` code lists replaced by the table everywhere (load-in switch, double booking, staffing, gig count, role filter, lineups, MyRole, freelancer/PO eligibility, import validation). Grep for every use and list them in your report.
- [ ] Endpoints `GET/POST/PATCH/DELETE /api/musician-roles`, `PUT /api/musician-roles/order` exactly as specified, incl. key generation (transliteration, collisions with roles and fixed CostTypes), DUPLICATE names, usage counts, 409 `ROLE_IN_USE`. Accountant → 403 (not on the allowlist).
- [ ] Validation of uses: new uses need an active role; unchanged inactive uses allowed. `?role=` accepts any existing key.
- [ ] `/api/reference.musicianRoles` + derived `costTypes.musicianRoles` / `personRoles`; `typeNameFi/En` on `FreelancerLine` and `PublicPurchaseOrder.lines[]`.
- [ ] Seed/import `musicianRoles` section (upsert by key), README documented; referencing an unknown key is a validation error.
- [ ] Tests (synthetic data): migration keeps data; CRUD + order + key generation + collisions + duplicates + ROLE_IN_USE + usage counts; inactive role rejected for new cost line / lineup line / person role but kept when unchanged; a newly created role works end-to-end (person role, lineup line, cost line, double booking, load-in, my events, freelancer line with typeName); reference shapes; import. Full suite + lint pass.

## Out of scope
UI. Making internal roles / expense categories configurable.
