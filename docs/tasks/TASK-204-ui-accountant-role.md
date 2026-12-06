# TASK-204: Accountant role in the UI + invoice status on Laskutus

- **owner:** ui
- **status:** done
- **spec:** docs/api-contract.md "Accountant role (owner request 2026-12-06)"
- **depends on:** none (MSW mocks; real API via TASK-064)

## Acceptance criteria
- [ ] Types: `Partner.role`, `Person.partner.role`; MSW mocks support the role, the PUT body `role`, the 409s, and return 403 for an accountant on non-allowed endpoints (mock dev login with a synthetic accountant).
- [ ] Laskutus (`/invoicing`, all users): each row gets the same Lähettämättä ⇄ Lähetetty status control as the gig page invoice rows (PATCH `{ status }`), with pending/error states like there; refresh `['invoice-rows']` and the gig's queries after a change. Works on phone rows.
- [ ] Accountant session: menu shows only Laskutus and Ostotilaukset (+ language, sign out); start page `/invoicing`; every other app route redirects to `/invoicing`; no year selector side effects or requests to forbidden endpoints (no 403s in the console on the two pages). Gig and person links on Laskutus and PO pages (list, detail, history, create dialog) render as plain text for an accountant. PO actions (create by hand, pay/unpay, cancel) work as for partners.
- [ ] Partner choices and filters (seller, producer, task owner, hours, Omat keikat, people "only partners" filter, etc.) offer only active `PARTNER`-role users; names of accountants still resolve wherever an id is shown (PO paidBy/cancelledBy, histories).
- [ ] Person page partner section: role choice "Osakas / Partner" · "Kirjanpitäjä / Accountant" (grant and change), error texts for `CANNOT_REMOVE_SELF` / `LAST_PARTNER`; people list tag "Kirjanpitäjä / Accountant". FI + EN.
- [ ] Unit tests for the above; e2e spec (sign in as the seed's synthetic accountant: only two menu items, `/events` redirects, mark an invoice row sent on Laskutus, mark a PO paid) — needs TASK-064; say if not run. No horizontal scroll at 375 / 600–1920 on changed pages. Tests, lint, build pass. `docs/design.md` one line.

## Out of scope
Backend. Email+password sign-in.
