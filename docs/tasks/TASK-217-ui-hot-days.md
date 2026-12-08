# TASK-217: Hot day markers (Keikat list + offer/gig forms)

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Hot days (owner request 2026-12-08)"
- **depends on:** none (MSW mocks; real API via TASK-069)

## Acceptance criteria
- [ ] Types + API + MSW mock for `GET /api/hot-days` (computed from mock offers, same rules).
- [ ] Keikat list: 🔥 after the date of gigs whose start date is hot (desktop + phone rows, deleted view too), with "Kuuma päivä: N tarjousta / Hot day: N offers" as tooltip and accessible label; does not widen the date column (no sideways scroll 375 / 600–1920). One request per selected year; invalidated when offers change.
- [ ] Forms: "Kuuma päivä 🔥 / Hot day 🔥" + "N tarjousta / N offers" badge next to the date on the new-offer form, new-gig form and convert dialog when the chosen date is hot (`from=to=date`); hidden while loading / on error / not hot; updates when the date changes.
- [ ] Unit tests + e2e (create 3 offers on a date → gig on that date shows 🔥 in the list; new-offer and new-gig forms show the badge for that date and not for another). Own E2E DB name/ports, targeted specs. Tests, lint, build pass. `docs/design.md` one line.
