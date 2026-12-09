# TASK-219: Hot days by gigs; remove 🔥 from Tarjoukset

- **owner:** ui
- **status:** todo
- **spec:** docs/api-contract.md "Hot days count gigs, not offers (owner request 2026-12-09)"
- **depends on:** none (MSW mocks; real API via TASK-070)

## Acceptance criteria
- [ ] Types/mock: `HotDay = { date, eventCount }`; mock counts non-deleted SOLD events by start date (≥ 3).
- [ ] Keikat list: 🔥 + "Kuuma päivä: N keikkaa / Hot day: N gigs" (desktop, phone, deleted view) — layout as today.
- [ ] Tarjoukset list: 🔥 removed everywhere (table, phone rows, deleted view); remove `useHotDaysOfDates` if unused.
- [ ] Forms (new offer, new gig, convert dialog): badge text "N keikkaa / N gigs" with the gig rule.
- [ ] Cache: hot days refresh after gig create / move / cancel / uncancel / delete / restore / offer convert; no longer tied to offer edits.
- [ ] Unit tests + e2e 36 rewritten (3 sold gigs on a date → 🔥 on Keikat and badge on forms; 2 sold + 1 cancelled → none; 3 offers on a date → no 🔥 anywhere; Tarjoukset never shows 🔥). Own E2E DB name/ports, targeted specs (16, 33, 36). Tests, lint, build pass. `docs/design.md` hot-day line updated.
