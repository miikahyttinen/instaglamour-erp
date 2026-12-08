# TASK-215: Remove lineup from offers (UI)

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Offers have no lineup (owner request 2026-12-08)"
- **depends on:** none (MSW mocks; real API via TASK-067)

## Acceptance criteria
- [ ] Types/mocks without offer `lineup`. New-offer form: no lineup / performers field (incl. any lineup-template-to-performers helper). Offer page: no lineup field. Public offer page (`/o/:token`) and the internal preview: no lineup section, layout still balanced.
- [ ] Convert dialog and new-gig form unchanged (lineup chosen there).
- [ ] Remove now-unused i18n keys/components. Unit tests + affected e2e (16 offers, public offer spec) updated. Own E2E DB name/ports, targeted specs. Tests, lint, build pass. `docs/design.md` updated if it mentions the offer lineup.
