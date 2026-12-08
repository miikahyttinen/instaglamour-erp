# TASK-214: Producer table takes 40 % of the year summary width on desktop

- **owner:** ui
- **status:** done
- **spec:** owner request 2026-12-08 (UI only); follows TASK-213
- **depends on:** TASK-213 (merged)

## Acceptance criteria
- [ ] In the desktop side-by-side layout (same breakpoint as TASK-213, ≥ 1080 px summary width) the producer counts table column is **40 %** of the summary's horizontal space and the tiles column **60 %** (gap included sensibly). The table fills its 40 % column (`width: 100%`): name column left, Q1–Q4 + Yhteensä right-aligned, extra space goes to the number columns evenly. Tiles stay 3 × 2 in their 60 %.
- [ ] Below the breakpoint: unchanged (stacked).
- [ ] e2e 29 layout checks updated (table ≈ 40 % ± a few px of the summary width at 1440 / 1920, collapsed 1280); no sideways scroll at 375 / 600–1920. Own E2E DB name/ports, targeted specs (12, 29). Unit tests, lint, build pass. `docs/design.md` Tuottajat line updated.

## Out of scope
Breakpoint change; backend.
