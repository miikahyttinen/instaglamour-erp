# TASK-063: Fix time-dependent offers test

- **owner:** backend
- **status:** todo
- **spec:** none (test fix only)
- **depends on:** none

## Acceptance criteria
- [ ] `backend/test/offers.test.ts` > "creates an offer and returns OfferDetail…" no longer depends on today's date (it fails since 2026-11-15 because `eventDate` 2026-11-14 is now past → `expired: true`). Use a date relative to today or freeze the clock. Check the same file (and other tests) for other fixed dates that will expire soon and fix them the same way.
- [ ] No production code changes. Full backend suite + lint pass.
