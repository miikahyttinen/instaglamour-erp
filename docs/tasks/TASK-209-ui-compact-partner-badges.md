# TASK-209: Compact partner badges and selects

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Compact partner badges and selects (owner request 2026-12-07)"
- **depends on:** none (no API change)

## Acceptance criteria
- [ ] `PartnerBadge`: first name only, full name in `title` + accessible name; fixed 22 px height and fixed width from one token `--partner-badge-width` (fits ~9 characters); longer names ellipsised; centred text. People list and person page keep full-name, auto-width badges.
- [ ] `InlinePartnerSelect` / `.partner-select`: compact — height = badge height (22–24 px), badge font size, smaller padding, small chevron, fixed width (badge width + chevron), first name in the closed state; options may show full names. Keyboard/focus ring still visible. List rows with selects go back to normal row height.
- [ ] Applies everywhere badges/selects are used (event list + producer counts, event page, offers list/page, tasks, hours, PO pages, histories, settings/import logs). No column gets wider; no sideways scroll at 375 / 600–1920.
- [ ] Styleguide updated; unit tests (first name shown, title has full name, fixed width class/token, select compact) and affected e2e specs updated (text matching may change: 29, 31, 32 …). Own E2E DB name/ports, targeted specs only. Tests, lint, build pass. `docs/design.md` badge line updated.

## Out of scope
Backend; colour map.
