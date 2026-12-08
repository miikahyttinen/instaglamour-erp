# TASK-216: "Arvioitu hinta" on offers; price set when converting

- **owner:** ui
- **status:** todo
- **spec:** docs/api-contract.md "Offer price is an estimate (owner request 2026-12-08)"
- **depends on:** none (MSW mocks; real API via TASK-068)

## Acceptance criteria
- [ ] Offer price labelled "Arvioitu hinta / Estimated price" on the new-offer form, offer page, offer list column header (TASK-212 order unchanged) and wherever offer price is named (KPI cards, filters, history labels). FI + EN.
- [ ] Convert dialog: Hinta field starts empty, is required (client-side + server 400 shown), with the hint "Arvio: <money>" when the offer has an estimate. New-gig form unchanged.
- [ ] MSW mock event-draft returns `priceCents: null`. Unit tests + e2e (16 offers / convert spec: price empty, convert blocked until filled, gig gets the typed price not the estimate). Own E2E DB name/ports, targeted specs. Tests, lint, build pass.
