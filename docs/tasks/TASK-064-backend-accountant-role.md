# TASK-064: Accountant role (Partner.role, access allowlist)

- **owner:** backend
- **status:** done
- **spec:** docs/api-contract.md "Accountant role (owner request 2026-12-06)"
- **depends on:** none

## Acceptance criteria
- [ ] Migration: `partner.role` (`PARTNER` default | `ACCOUNTANT`); existing rows PARTNER. `role` in Partner DTO and `Person.partner`.
- [ ] `PUT /api/people/{id}/partner` accepts optional `role` (default PARTNER), changes role of an existing partner; `role: INVALID_VALUE`; own role change → 409 `CANNOT_REMOVE_SELF`; demoting the last active PARTNER → 409 `LAST_PARTNER`. `DELETE` `LAST_PARTNER` counts PARTNER role only.
- [ ] Every place where business logic means "partner" uses role PARTNER only: seller/producer/task-owner validation, `NOT_PARTNER` check, offer-convert fallback seller, hours totals rows, `yearSummary.producerCounts` rows, `/api/me/events`, and any other partner list you find (grep all partner queries; list them in your report).
- [ ] Accountant allowlist enforced centrally (one hook/guard, not per route) exactly as in the contract; everything else 403 `FORBIDDEN`. `PATCH /api/invoice-rows/{id}` by an accountant with any key other than `status` → 403. Partner behaviour unchanged.
- [ ] Seed/import: optional `role` on partners (seed README + `seed.example.json` gets one synthetic accountant, e.g. "Accountant A", `accountant@example.com`).
- [ ] Tests (synthetic data): allowlist (allowed routes 200, sample of forbidden routes 403 incl. GET /api/events, /api/people/{id}, /api/years/{y}), invoice PATCH status-only, PO create/pay/unpay/cancel as accountant (paidBy = accountant id), role change rules, accountants excluded from producerCounts / hours totals / NOT_PARTNER. Full suite + lint pass.

## Out of scope
UI. Email+password sign-in.
