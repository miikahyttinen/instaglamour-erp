# TASK-213: Keikat year summary — tiles and producer table side by side on desktop

- **owner:** ui
- **status:** todo
- **spec:** owner request 2026-12-08 (UI only, no API change)
- **depends on:** none

## Goal
On desktop, the Keikat (`/gigs`) year summary shows the six sum tiles and the producer counts table **side by side**, above the gig table:

```
| tile tile tile | producer |
| tile tile tile | table    |
[ gig table (full width)      ]
```

Tablet and phone keep today's layout (tiles, then the producer table below, then the gig table).

## Acceptance criteria
- [ ] Desktop (use the project's existing desktop breakpoint — the one where the sidebar is shown expanded / wide layouts kick in; document which in design.md): left column = the six tiles in a 3 × 2 grid (same tile order, same "cancelled" line under the tiles), right column = the producer counts table; both columns top-aligned, the table sized to its content (doesn't stretch to half the page) and the tiles take the remaining width. Gig table below, full width.
- [ ] Below that breakpoint: exactly today's layout.
- [ ] Holds with 0 producers / many producers (table taller than the tiles is fine), long first names (badges are fixed width), FI and EN, sidebar expanded and collapsed. No sideways scroll at 375 / 600–1920.
- [ ] Unit/layout tests where practical + e2e layout check at 1280 / 1440 / 1920 (side by side) and 900 / 375 (stacked). Own E2E DB name/ports, targeted specs (10, 12, 29). Tests, lint, build pass. `docs/design.md` updated (Tuottajat line).

## Out of scope
Backend; tile contents.
