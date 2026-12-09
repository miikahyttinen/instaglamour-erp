# TASK-220: Right-click / long-press to mark a day hot

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Manual hot-day marks (owner request 2026-12-09)"
- **depends on:** none (MSW mocks; real API via TASK-071)

## Acceptance criteria
- [ ] Types, API, MSW mock (marks store; hot-days applies overrides for both kinds; PUT/DELETE/marks endpoints; accountant 403).
- [ ] Keikat list rows (desktop table, phone rows; not the deleted view): right-click opens a small context menu for the gig's start date; long-press (~500 ms, touch) opens it on phones without triggering row navigation or text selection; Context-Menu key / Shift+F10 on the focused row link opens it. Items per contract (mark hot / mark not hot / reset to automatic). Positioned at the pointer, kept on screen, closes on Esc / outside click / scroll; focus management and ARIA `menu` / `menuitem`. Browser context menu suppressed only on gig rows.
- [ ] 🔥 tooltip shows AUTO vs MANUAL text; badge on forms follows the effective rule. Refetch hot days (both kinds) + marks after a change; optimistic update optional.
- [ ] Unit tests (menu items per state, PUT/DELETE calls, long-press vs click, keyboard opening, Esc) + e2e (right-click mark hot on a 1-gig date → 🔥 marked; mark not hot on a 3-gig date → no 🔥; reset → automatic again; phone long-press opens the menu). Own E2E DB name/ports, targeted specs (33, 36 + new). Tests, lint, build pass. `docs/design.md` one line.

## Addition (owner 2026-12-09)
- [ ] Hot Keikat rows (effective hot, AUTO or MANUAL) get a slim orange accent on the left edge (≈ 3 px bar or soft left gradient tint; pastel; light + dark theme tokens), desktop and phone rows, not the deleted view; no layout width change; updates immediately after marking. Unit + e2e check (class/style present on hot rows only).
