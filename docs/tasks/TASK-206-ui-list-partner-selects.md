# TASK-206: Seller/producer selects in list tables; producer counts caption removed

- **owner:** ui
- **status:** todo
- **spec:** docs/api-contract.md "Seller / producer editable in list tables (owner request 2026-12-07)"
- **depends on:** none (no API change)

## Acceptance criteria
- [ ] Keikat list: Myyjä and Tuottaja cells are inline partner selects (reuse the event page component, partner colour badge look, active PARTNER-role options) saving via PATCH; saving/saved/error states; BR-027 errors/notice handled like the event page; read-only badge in the deleted view.
- [ ] Tarjoukset list: Myyjä cell is the same inline select (offer PATCH `{ sellerId }`); read-only for deleted offers.
- [ ] Interacting with a select does not trigger row navigation/link; sort and filter on these columns still use the saved value; caches refresh (list, yearSummary/producer counts, event/offer detail).
- [ ] Producer counts table: no visible caption above it; `aria-label` keeps an accessible name; header row unchanged.
- [ ] No column gets wider; no sideways scroll at 600–1920 (existing layout e2e pass); phone rows unchanged.
- [ ] Unit tests (change seller/producer from the list, error state, deleted view read-only, no navigation on click, caption gone) + e2e (change producer on the list → producer counts row updates; change offer seller on the list). Use your own E2E DB name/ports, targeted specs only. Tests, lint, build pass. `docs/design.md` one line.

## Out of scope
Backend; offer producer (offers have no producer).
