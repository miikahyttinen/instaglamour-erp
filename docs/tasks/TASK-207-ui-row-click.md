# TASK-207: Whole-row click opens the gig / offer

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Whole-row click in list tables (owner request 2026-12-07)"
- **depends on:** none (no API change)

## Acceptance criteria
- [ ] Keikat and Tarjoukset lists (desktop table + phone rows, normal and deleted views): clicking a non-interactive part of a row navigates to the event / offer page. Prefer one shared mechanism in ExcelTable (e.g. a `rowHref` prop) over per-page handlers.
- [ ] Clicks on links, buttons, selects, inputs, labels and other controls inside the row keep their own behaviour only (client link → client page, offer's gig link → event page, seller/producer/disposition selects, convert, icons).
- [ ] Ctrl/Cmd-click and middle-click open in a new tab; no navigation if text is selected; pointer cursor and hover style on rows; no extra tab stops (name link stays the keyboard path).
- [ ] Unit tests (row click navigates, client link goes to client, select/button clicks don't navigate, modifier click opens new tab, text selection doesn't navigate) + e2e (click an empty cell on each list opens the item; click client opens client). Own E2E DB name/ports, targeted specs only. Tests, lint, build pass. `docs/design.md` one line.

## Out of scope
Other lists (Laskutus, POs, people…); backend.
