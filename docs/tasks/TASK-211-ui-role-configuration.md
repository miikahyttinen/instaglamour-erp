# TASK-211: Role configuration page + role names from data

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Role configuration — musician roles become data (owner request 2026-12-07)"
- **depends on:** none (MSW mocks; real API via TASK-066)

## Acceptance criteria
- [ ] Types: `MusicianRole`, `reference.musicianRoles`, role keys as `string` where musician roles appear (keep fixed types typed); `typeNameFi/En` on public freelancer lines. MSW mocks for all `/api/musician-roles` endpoints and reference (seeded with the 13 current roles), incl. errors.
- [ ] One role-name helper (`roleName(key, lang)`) used everywhere musician role names are shown — cost lists, lineups editor, people list/filter/person page, My gigs/Omat role chips, event page, PO pages, freelancer page (public: `typeNameFi/En`), histories, import results, styleguide. Remove musician role labels from i18n (keep OTHER_ROLE, internal, expense labels). Unknown key → key.
- [ ] New choices (person roles picker, cost line type picker, lineup editor, convert dialog, role filter for new filtering is fine with all) offer only **active** roles in configured order; existing inactive values still display with their name.
- [ ] Asetukset tab "Roolit / Roles" (`/settings/roles`) per contract: ordered list with up/down (keyboard accessible), inline FI/EN name edit, usage counts, Aktiivinen switch, Poista only when unused (else hint), add form; error texts for DUPLICATE / REQUIRED / TOO_LONG / ROLE_IN_USE; inactive rows muted; caches (`reference`, roles list) refresh after changes. Phone layout; no sideways scroll at 375 / 600–1920.
- [ ] Unit tests + e2e (needs TASK-066; add a role, give it to a person, add it as a cost line on a gig, rename it → new name shows on the gig, hide it → not offered for new lines but still shown; delete blocked while in use). Own E2E DB name/ports, targeted specs. Tests, lint, build pass. `docs/design.md` one line.

## Out of scope
Backend.
