# TASK-210: Tasks sortable by owner; "Omat / For me" page with my tasks

- **owner:** ui
- **status:** todo
- **spec:** docs/api-contract.md "Tasks sort by owner; "Omat / For me" page (owner request 2026-12-07)"
- **depends on:** none (no API change)

## Acceptance criteria
- [ ] Tehtävät: owner header sortable (asc → desc → default), stable within owner, `aria-sort`; works with status filter and "only mine"; phone sort select in the filter bar. Sort by owner's display name (first name/full name as shown).
- [ ] Page renamed FI "Omat" / EN "For me" (menu, page heading, document title); route `/for-me`, redirects from `/my-gigs` and `/year`; partner start page = `/for-me` (accountant start page unchanged `/invoicing`); single-person menu icon distinct from People.
- [ ] "Omat tehtävät / My tasks" section between gigs and offers: open tasks owned by me, Tasks page row component, empty text, shared cache with Tasks page. Phone layout like the Tasks page rows. No sideways scroll at 375 / 600–1920.
- [ ] Update every internal link/test/e2e that used `/my-gigs` or the old name. Unit tests (sort toggling, phone sort select, rename + redirects, my tasks section incl. empty and mark done) + targeted e2e (own DB name/ports). Tests, lint, build pass. `docs/design.md` updated (My gigs line → For me).

## Out of scope
Backend.
