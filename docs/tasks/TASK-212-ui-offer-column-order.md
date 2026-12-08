# TASK-212: Tarjoukset list column order

- **owner:** ui
- **status:** todo
- **spec:** owner request 2026-12-08 (UI only, no API change)
- **depends on:** none

## Goal
Reorder the columns of the Tarjoukset (`/offers`) desktop table to exactly:
Tapahtuma, Luotu, Tapahtumapäivä, Paikka / kaupunki, Asiakas, Tila, Myyjä, Lähde, Tapahtumatyyppi, Lopputulos, Hinta, Linkitetty keikka, Toiminnot
(keys: event, created, eventDate, place, client, status, seller, source, eventType, disposition, price, linkedEvent, actions).

## Acceptance criteria
- [ ] Desktop table columns in that order (FI and EN). Labels unchanged. Sorting, filters, column-hiding priorities (which columns hide at narrower widths) and whole-row click unchanged.
- [ ] Phone rows and the deleted-offers view unchanged.
- [ ] No sideways scroll at 600–1920 (e2e 10/12/16 pass). Update any tests/e2e that rely on column positions. Unit tests (header order), lint, build pass. Own E2E DB name/ports, targeted specs. `docs/design.md`: note the column order on the offer list line.

## Out of scope
Backend; Keikat list.
