# TASK-205: Partner colour badges everywhere

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Partner colour badges (owner request 2026-12-07)"
- **depends on:** none (MSW mocks; real API via TASK-065)

## Acceptance criteria
- [ ] Types `Partner.color`, `PersonPartner.color`, `PartnerColor`; MSW mocks incl. the PATCH (synthetic partners with distinct colours).
- [ ] One `PartnerBadge` component (styleguide entry): 6 px radius, pastel fill + same-hue dark text per colour, neutral grey for null, body font normal case, tag height, readable in light and dark theme (AA contrast). Colour tokens defined once (CSS custom properties), not hard-coded per use.
- [ ] Every place a partner's name is shown as a value uses the badge — grep for all partner-name lookups (reference partners by id) and list them in your report. At least: event list (seller/producer cols + phone rows), event page, offers list/page, tasks, hours pages, producer counts table, My gigs, people list/person page, PO pages + history, event/offer/PO histories, client page, Laskutus, Settings if partners appear. Not in native selects/options, inputs, or running notice/error sentences. Table layouts must not get wider (no new sideways scroll at 375 / 600–1920; phone rows still fit).
- [ ] Person page partner section: colour picker (8 swatches + none, keyboard accessible, aria-labels with colour names FI/EN) saving via PATCH with the usual saving/saved/error states, live badge preview. Hidden for accountants' own view (they can't reach the page anyway).
- [ ] Unit tests (badge colours/null, picker save + error, a sample of pages render badges); e2e: set a colour on the person page and see the badge on the event list (needs TASK-065; say if not run). Existing e2e specs updated where text matching changes. Tests, lint, build pass. `docs/design.md`: replace/extend the tag rules with the badge rule.

## Out of scope
Backend.

## Addition (owner decision 2026-12-07)
- [ ] One committed constant (e.g. `frontend/src/components/partnerColors.ts`) maps first names → colours (the five owner-given names and colours; see `frontend/src/components/partnerColors.ts`) (match the first word of the partner's person name, case-insensitive). Precedence: map → stored `color` → grey. Person page picker shows a note "Väri on määritetty koodissa / Colour is set in code" when the map applies. This is the only allowed place for real names (CLAUDE.md exception); tests still use synthetic names (test the map lookup with an injected map or one synthetic entry, not the real names).
