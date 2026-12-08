# TASK-218: Hot day 🔥 on the Tarjoukset list

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Hot days" → "Tarjoukset list (2026-12-08)"
- **depends on:** TASK-217 (merged)

## Acceptance criteria
- [ ] Reuse `HotDayFlame` / `useHotDaysOfYear`: 🔥 with tooltip/accessible label after Tapahtumapäivä on offer rows whose event date is hot — desktop table, phone rows (line 2 date), deleted view. One request per distinct event-date year of the listed offers (shared cache with Keikat); refreshed on offer changes (already via `refreshAfterOfferChange`).
- [ ] Date column not wider; no sideways scroll at 375 / 600–1920; TASK-212 column order and row click unchanged.
- [ ] Unit tests + extend e2e 36 (the 3 offers on the hot date show 🔥 on Tarjoukset; an offer on another date doesn't). Own E2E DB name/ports, targeted specs (16, 33, 36). Tests, lint, build pass. `docs/design.md` hot-day line updated.
