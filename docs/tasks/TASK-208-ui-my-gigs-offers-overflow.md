# TASK-208: My gigs "Tarjoukset" table scrolls sideways at 600 px

- **owner:** ui
- **status:** done
- **spec:** docs/design.md "Responsive, no horizontal scroll" / "Every table" rules; contract "My gigs" offers section (2026-11-09)
- **depends on:** none

## Goal
On My gigs (`/my-gigs`), the "Tarjoukset / Offers" table (`MyOffersSection`) is ~14 px wider than its container at 600 px with the sidebar expanded once a few offers exist (seen in e2e 12-layout-v2 "full-width pages": 587–588 > 574 after 16-offers created data). Make it fit at every width.

## Acceptance criteria
- [ ] Reproduce with realistic synthetic data (long client/offer names, both tags). Fix by wrapping text cells / hiding lower-priority columns / phone layout below 600, per design.md — no sideways scroll at 600–1920 (sidebar expanded and collapsed) and 375.
- [ ] e2e 12-layout-v2 passes when run after 16-offers (run `16-offers` then `12-layout-v2` on the same DB to prove it); consider seeding long-named offers in the layout spec itself so it doesn't depend on run order.
- [ ] Unit/e2e tests, lint, build pass. Own E2E DB name/ports, targeted specs only.

## Out of scope
Other pages.
