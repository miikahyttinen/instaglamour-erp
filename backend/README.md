# Instaglamour ERP — backend

Node 24 + TypeScript (strict), Fastify, Prisma 7 (PostgreSQL 16), Zod, Vitest, ESLint.
API contract: `../docs/api-contract.md`.

## First-time setup

```bash
# 1. Databases (from the repo root): dev on :5432, tests on :5433
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env          # then edit: SESSION_SECRET, AUTH_ALLOWED_DOMAIN, Google client…
npm install                   # also generates the Prisma client
npm run db:migrate            # apply migrations
npm run db:seed               # seed/seed.local.json if present, else seed/seed.example.json
npm run dev                   # API on http://localhost:3000
```

`npm install` / `npm ci` (and `npm run build`) work without `.env`: `prisma generate` doesn't
connect to the database, so `prisma.config.ts` uses a placeholder URL for `generate` only.
`db:migrate`, `db:seed`, `dev` and `start` still need a real `DATABASE_URL` and fail with an
error naming it when it's missing (`npm test` uses `TEST_DATABASE_URL`).

For local work without Google, set `DEV_LOGIN_ENABLED=true` in `.env` and sign in with
`POST /api/auth/dev-login {"email": "partner.a@example.com"}` (example seed). **Never enable it
outside local development.**

`.env`, `seed/seed.local.json` and uploads are gitignored — never commit them (BR-090).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start with reload (tsx watch) |
| `npm run build` / `npm start` | Compile to `dist/` / run the compiled server |
| `npm test` | Vitest against the **test** database (`TEST_DATABASE_URL`, migrated automatically) |
| `npm run lint` | `tsc --noEmit` + ESLint |
| `npm run db:migrate` | Apply pending migrations (`prisma migrate deploy`) |
| `npm run db:migrate:dev -- --name x` | Create a new migration after editing `prisma/schema.prisma` |
| `npm run db:seed` | Load seed data (idempotent) — see `seed/README.md` |
| `npm run db:reset` | **Delete all data**, then seed |

## Environment (`.env`)

| Variable | Meaning |
|---|---|
| `NODE_ENV` | `production` = serve the built frontend (`FRONTEND_DIST_DIR`) with SPA fallback, `HOST` default `0.0.0.0`, and refuse unsafe config (`DEV_LOGIN_ENABLED=true`, non-https `FRONTEND_URL`). See root README, "Deploy to Railway" |
| `PORT` | API port (default 3000) |
| `HOST` | Bind address (default `127.0.0.1`; `0.0.0.0` with `NODE_ENV=production`) |
| `FRONTEND_DIST_DIR` | Production only: built frontend (default `../frontend/dist`, relative to `backend/`) |
| `DATABASE_URL` / `TEST_DATABASE_URL` | Dev and test databases (must differ — tests empty theirs) |
| `SESSION_SECRET` | Signs cookies; ≥ 16 chars, e.g. `openssl rand -hex 32` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth "Web application" client |
| `GOOGLE_REDIRECT_URL` | Must be an authorised redirect URI of that client, e.g. `http://localhost:3000/api/auth/google/callback` |
| `AUTH_ALLOWED_DOMAIN` | Only verified Google accounts in this domain may sign in (BR-070) |
| `AUTH_EXTRA_ALLOWED_EMAILS` | Optional: comma-separated exact addresses outside the domain treated as if they were in it (case-insensitive, trimmed), e.g. `someone@example.org`. Applies to Google sign-in, dev login and partner emails; they must still be active partners. An entry that is not an email address stops startup. Unset/empty = none |
| `DEV_LOGIN_ENABLED` | `true` registers `POST /api/auth/dev-login` (otherwise 404) |
| `INVOICE_JOB_ENABLED` | Optional, default on: the automatic final invoice job ("Loppulasku", at startup and every 15 min). `false` turns it off |
| `FRONTEND_URL` | Where the Google callback redirects (`/` or `/login?error=…`), e.g. `http://localhost:5173` |
| `UPLOAD_DIR` | Legacy file storage, outside the repository. Reference photos are stored in the database (`reference.image_data`, TASK-060); at every startup the backend moves any older photo file still named by `reference.image_storage_key` from here into the database (idempotent; a missing file clears that photo; files are never deleted, nothing new is written). Old event attachment files stay here unused. May be missing |

`GET /api/health` (no session) → `200 { "ok": true }` after a `SELECT 1`, `503 { "ok": false }` when the
database is unreachable; used as the platform healthcheck.

## Sign-in

`GET /api/auth/google/start` → Google (authorization code + PKCE, state in a signed short-lived
cookie, `hd` hint unless `AUTH_EXTRA_ALLOWED_EMAILS` is set) → `GET /api/auth/google/callback`: the
code is exchanged server-side, the ID token is verified (signature, audience, expiry) and the email must
be Google-verified, in `AUTH_ALLOWED_DOMAIN` or listed in `AUTH_EXTRA_ALLOWED_EMAILS`, and belong to an
**active** partner. The allow-list check is one helper, `isAllowedEmail` (`src/auth/allowedEmail.ts`),
shared by Google sign-in, dev login and partner email validation (people endpoint and import). On success an httpOnly, `SameSite=Lax` session cookie
is set (30 days, sliding; sessions are stored hashed in the `session` table).
A session of a partner who is no longer active is refused (401) and deleted.

Partner status (UC-032, BR-110…112) is managed with `PUT/DELETE /api/people/{id}/partner`
(`src/partners/store.ts`). Every grant/revoke runs in one transaction under a Postgres advisory lock
(`pg_advisory_xact_lock`), so the "not yourself" / "not the last active partner" guards hold under
concurrent requests. Removal deactivates the partner (the row and its id stay, so old events, offers,
tasks and hours keep it) and deletes all its sessions in the same transaction; changing an active
partner's email also ends its sessions (except the requester's own). The email must be in
`AUTH_ALLOWED_DOMAIN` or listed in `AUTH_EXTRA_ALLOWED_EMAILS` (checked on the server) and is unique case-insensitively (DB index
`partner_email_lower_key`). New seller/producer/owner choices must be active partners.

Partner colour (TASK-065): `partner.color` is a nullable enum (`RED` … `TEAL`, not unique) shown as
the partner's badge in the UI. `PATCH /api/people/{id}/partner` `{ color }` sets or clears it (any
role, inactive too; nothing else changes, no lock needed). Accountants get 403 from the allowlist
guard. The seed applies a given `color` on every run (see `seed/README.md`).

Accountant role (TASK-064): `partner.role` is `PARTNER` (default) or `ACCOUNTANT`, set/changed with
the same `PUT` (`role`). In business logic "partner" always means an active `PARTNER`-role row
(`ACTIVE_PARTNER_WHERE` / `isActivePartner` in `src/partners/store.ts`). What an accountant session
may call is decided in one place, `src/auth/accountantAccess.ts` (an allowlist checked in an
`onRequest` hook before any validation, plus the status-only body check for
`PATCH /api/invoice-rows/{id}`); everything else is 403 `FORBIDDEN`. Routes never check the role.

Every `/api/*` route except `/api/auth/*` and the exact public routes
`GET /api/public/offers/{token}`, `GET /api/public/offers/{token}/references/{id}/image`,
`GET /api/public/freelancers/{token}` and `POST /api/public/freelancers/{token}/purchase-orders`
returns 401 without a session (`PUBLIC_ROUTES` in `src/app.ts`).

Public rate limits: 60 requests/min per IP. The public offer page and the freelancer endpoints share
one budget; public reference photos have their own. They key on `request.ip`. The app sets `trustProxy: true`, so that IP comes
from `X-Forwarded-For`: only expose the server behind a proxy that sets it (otherwise a client can
spoof it and bypass the limit).

## Purchase orders (UC-033, UC-034)

- **Freelancer link** `/f/<token>`: `person.freelancer_token` (32 random bytes, base64url, unique).
  Existing people were backfilled by migration `20261016120000_purchase_orders` (column default built
  from `gen_random_uuid()` + `sha256`, no extension needed); regenerate uses the Node CSPRNG. An
  inactive person's link is 404. **Active partners have no freelancer link** (BR-113, 2026-10-18): their
  public link is 404 (view and create; re-checked under the PO lock), and `GET/POST
  /api/people/{id}/freelancer-link(/regenerate)` answer 409 `PERSON_IS_PARTNER` (unknown person → 404
  first). Removing partner status makes the same token work again. Existing POs of a person who becomes
  a partner stay manageable as before. The public view whitelists fields (FreelancerView / PublicPurchaseOrder).
- **Creating a PO** (public POST) runs in one transaction: `pg_advisory_xact_lock` per person, then
  `SELECT … FOR UPDATE` on the cost lines and `FOR SHARE` on their events, then the BR-114 check for every
  id — all or nothing (409 `COST_LINE_NOT_ELIGIBLE`, `details.costLineIds`). FUEL lines are never
  eligible (and not shown) because they can't be paid. Numbers: name slug + `purchase_order_seq`
  (global, never reused; gaps are possible after a failed request).
- **Manual POs by partners** (2026-10-31, TASK-043): `POST /api/purchase-orders` `{ personId, costLineIds }`
  uses the same `createPurchaseOrder` (same lock, numbering, snapshots, all-or-nothing) with
  `eligibility: 'PARTNER'` — upcoming SOLD events are allowed (no "played" rule) — and records the partner
  on the CREATED event. Any existing person (also inactive or a partner) may get one; unknown/malformed
  `personId` → 400 `UNKNOWN_REFERENCE`, field errors for `personId` and `costLineIds` come together.
  `GET /api/people/{id}/po-eligible-lines?eventId=` lists the same eligible set, newest event first;
  an unknown or malformed `eventId` gives `[]`. The freelancer link keeps the played-only rule (BR-114).
- **VAT and sound check** (2026-11-04, TASK-050): the public POST takes `{ vatLiable, lines: [{ costLineId,
  soundcheck }] }` (legacy `{ costLineIds }` = `vatLiable: false`, all `soundcheck: true`). Per line
  (`src/purchaseOrders/amounts.ts`): `base` = budgeted fee; `soundcheck: false` → `deduction =
  min(base, setting fees.load_in_deduction)`; VAT-liable → `vat = round((base − deduction) × rate_bp / 10000)`
  with `fees.performer_vat_rate_bp` (optional setting, default 1350 when the row is missing; seedable);
  `amount = base − deduction + vat`. Settings are read inside the creating transaction. Stored on
  `purchase_order.vat_liable` and `purchase_order_line.base_cents/soundcheck/deduction_cents/vat_cents`
  (migration `20261104130000_po_vat_soundcheck` backfilled old lines: base = amount, soundcheck true, 0, 0).
  Totals = Σ amount; paying sets each cost line's actual = its line amount (incl. VAT). The cost line's
  budgeted fee is not changed. Partner POs always use soundcheck true / no VAT.
- **VAT rate choice** (2026-11-04, replaces the yes/no question): the public POST takes `{ vatRateBp,
  lines }`; allowed values = `[0, ...vatRatesBp]`, anything else → 400 `vatRateBp: INVALID_VALUE`, missing →
  `REQUIRED` (validated before the token lookup). Legacy bodies: `{ vatLiable, lines }` → `true` = the first
  configured rate (1350 by default), `false` = 0; `{ costLineIds }` = 0. If both `vatRateBp` and `vatLiable`
  are sent, `vatRateBp` wins. Rates (`resolveVatRates` in `src/purchaseOrders/amounts.ts`): setting
  `fees.performer_vat_rates_bp` (text, comma-separated basis points, e.g. `1350,2550`) if present and valid;
  else the default `[1350, 2550]` with the first rate replaced by the old `fees.performer_vat_rate_bp` if
  that row exists. `FreelancerView.settings` = `{ soundcheckDeductionCents, vatRatesBp }`. Stored on
  `purchase_order.vat_rate_bp`; `vat_liable` is kept and written as `vat_rate_bp > 0`; responses carry
  `vatRateBp` and `vatLiable`. Migration `20261104140000_po_vat_rate` backfilled `vat_liable = true` POs with
  the old single-rate setting (1350 if the row was missing), others 0. Partner POs: `vatRateBp: 0`.
- **No double sound-check deduction** (2026-11-04): `FreelancerLine` carries the cost line's `joinsLoadIn`
  and `loadInDeductionAppliedCents`. A cost line already at `joinsLoadIn = false` has the load-in deduction
  inside `budgetedCents` (BR-026), so both create paths (`poCostLineAmount` in
  `src/purchaseOrders/amounts.ts`) ignore the requested `soundcheck` and store `soundcheck: false`,
  `base = budgeted + loadInDeductionAppliedCents`, `deduction = loadInDeductionAppliedCents` (the remembered
  amount, not the current setting), `amount = budgeted + VAT(budgeted)`. Other lines are unchanged. No migration.
- **One active PO per cost line:** `purchase_order_line.active` is true while the PO is OPEN/PAID; the
  partial unique index `purchase_order_line_active_cost_line_key` backs the code check. Line snapshots
  (`cost_line_ref`, event, type, description, amount) keep cancelled POs intact if a freed cost line is
  deleted later (`cost_line_id` is then null).
- **Lock (BR-118, `src/purchaseOrders/lock.ts`):** checked inside the mutating transaction after a row
  lock on the cost line / event, so it can't race PO creation. PATCH counts as locked only if person,
  amount or load-in would actually change (description, or re-sending the same values, is allowed).
  Changing an event's seller/producer doesn't move SALES/PRODUCTION lines that are on a PO (BR-027).
- **Pay / unpay** update the cost lines and write event history entries `COST_PAID` / `COST_UNPAID` with
  `details.purchaseOrderNumber`. Every PO change appends a `purchase_order_event` (CREATED has
  `partner_id` null = the freelancer via the link, else the partner who created it by hand).
- **List year** = year of `created_at` in Europe/Helsinki and optional (without it: all years, newest
  first); `q` (number or current person name, case-insensitive) searches all years.

## Data import (UC-035)

- `POST /api/import?dryRun=true|false&filename=…` takes a seed-format JSON document as the body and
  loads it with the seed loader (`seed/load.ts`, same rules as `npm run db:seed`, BR-120) in one
  transaction. `dryRun=true` runs the whole load and rolls it back, so the counts are exact.
  `GET /api/import/runs` lists the last 50 real imports (table `import_run`: partner, time, file name,
  summary JSON). Dry runs are not logged. `npm run db:reset` empties the log too.
- **Body:** this route alone accepts up to 10 MB (413 `FILE_TOO_LARGE`; the rest of the API keeps
  Fastify's 1 MB). It has its own content-type parser that takes the raw text (any content type,
  UTF-8 BOM tolerated), so "not JSON" is a 400 with `details.errors: ["not valid JSON"]`.
- **Checks (BR-121):** all `validateSeed` errors plus partner emails outside `AUTH_ALLOWED_DOMAIN`
  and any `references[].image` are reported together in `details.errors`. The loader is called
  without `seedDir` / `uploadDir`, so an import never reads or writes files.
- **One at a time:** every load (app import and seed command) takes `pg_advisory_xact_lock`
  (`SEED_LOCK_KEY`) at the start of its transaction, so concurrent imports of the same file can't
  insert duplicates — the second one waits and then finds everything already there.
- **Summary:** per data type `{ created, updated, skipped }`. Only person `active`, lineup template
  roles and setting values are ever *updated*; everything else is insert-only (*skipped* if present).
  The seed command prints the same summary as a table.

## Gig → Event rename (TASK-032, SaaS phase 1)

"Gig" is called **Event** everywhere (api-contract "Rename Gig → Event"): routes `/api/events…` and
`/api/offers/{id}/event-draft`, fields `eventId`, `eventStartDate`…, error `EVENT_DELETED`; no aliases
for old paths. Migration `20261027120000_rename_gig_event` renames in place and keeps all data: tables
`gig` → `event`, `gig_event` → `event_history`, `gig_technical_setup_legacy` →
`event_technical_setup_legacy`, every `gig_id` → `event_id`, enums `GigStatus` → `EventStatus` and
`GigEventType` → `EventHistoryType`, plus constraint/index/sequence names; stored JSON keys that the API
returns as-is are renamed too (offer history `CONVERTED {gigId}` → `{eventId}`, import log summary
`gigs` → `events`). Prisma models: `Event`, `EventHistory` (relation `Event.history`),
`EventTechnicalSetupLegacy`. Seed/import files with the old top-level `gigs` key still load
(`seed/README.md`). Older migrations and their tests (`test/migration*.test.ts`) keep the old names
because they run against the schema as it was then.

## Role cleanup: Horn 1/2 and Technician removed (TASK-041)

`HORN_1`, `HORN_2` and `TECHNICIAN` are no longer in `CostType` / `MUSICIAN_ROLES` (api-contract "Role
cleanup"); requests that use them get 400 `INVALID_VALUE`. Migration `20261030120000_remove_legacy_roles`
converts the stored data, then recreates the Postgres enum without them: `HORN_1` → `TRUMPET`,
`TECHNICIAN` → `MIX`, `HORN_2` → `SAX` if the line's person has `SAX` but not `TROMBONE` in roles,
otherwise `TROMBONE`. Converted: cost lines, purchase order lines (person = the PO's person), lineup
template roles (no person → `TROMBONE`) and person roles (de-duplicated, `MUSICIAN_ROLES` order).
`updated_at` is not touched; history JSON keeps the old codes. Seed/import files with the old codes
still load and are converted the same way (`seed/README.md`, `convertLegacyRole` in
`src/domain/enums.ts`).

## Sales and production lines: partners only (2026-11-04)

`SALES` / `PRODUCTION` cost lines (`PARTNER_ONLY_TYPES` in `src/domain/enums.ts`) take only a person
linked to an **active** partner, or no person. `POST /api/events/{id}/cost-lines` checks it on create,
`PATCH /api/cost-lines/{id}` only when `personId` actually changes; otherwise 400 `VALIDATION_ERROR`
with `fields.personId = NOT_PARTNER` (an unknown id stays `UNKNOWN_REFERENCE`). No migration: existing
lines that break the rule stay as they are and remain editable (amount, description) until someone
changes their person. Seed/import are unchanged (historic data loads as is), and the automatic
seller/producer move (BR-027) only ever assigns partners.

## Lineups (TASK-051, 2026-11-06)

`GET/POST /api/lineup-templates`, `PATCH/DELETE /api/lineup-templates/{id}` (`src/routes/lineupTemplates.ts`,
`src/lineups/store.ts`). A lineup is an ordered list of lines of any `CostType` with `defaultCents`
(table `lineup_line`, formerly `template_role`) and an `active` flag; names are unique case-insensitively
(checked under an advisory lock). `PATCH lines` replaces the whole list; `DELETE` is 409 `LINEUP_IN_USE`
while any event (also deleted) links to it. `/api/reference` lists active lineups only.
Event create / offer convert (`src/events/create.ts`, `defaultCostLines` in `src/domain/costLines.ts`):
one cost line per lineup line, SALES/PRODUCTION get the seller/producer, missing SALES/PRODUCTION are
added at 0, a custom lineup gets OFFICE/SALES/PRODUCTION at 0; inactive lineup → `UNKNOWN_REFERENCE`.
The settings `fees.office_default` / `fees.sales_default` / `fees.production_default` are gone: migration
`20261106120000_lineup_lines` appended OFFICE/SALES/PRODUCTION lines with their DB values to every lineup
and deleted the rows. Seed/import: see `seed/README.md` (legacy `roles` still accepted and converted).

## Offers have no lineup (TASK-067, 2026-12-08)
The lineup is chosen only when converting an offer or creating an event. `OfferDetail` and `PublicOffer`
(also `preview`) have no `lineup`; `POST /api/offers` and `PATCH /api/offers/{id}` strip a `lineup` key
like any unknown key (no error, nothing stored or changed, no history entry). The `offer.lineup` column
is **kept with its data** (no migration): only seed/import still writes it (`offers[].lineup` stays
valid in seed files), and the API never reads or exposes it.

## Hot days (TASK-069, TASK-070 2026-12-09)
`GET /api/hot-days?from&to&kind` (routes/hotDays.ts, hotDays/hotDays.ts): hot dates in the inclusive range,
ascending. `kind` is optional: `events` (default) or `offers`.
- `kind=events` → `[{ date, eventCount }]`: dates on which at least `HOT_DAY_MIN_EVENTS` (3) non-deleted
  `SOLD` gigs start (cancelled and deleted gigs don't count; a multi-day gig counts on its start date only;
  offers don't count). One grouped query on `event.start_date` (uses the `event(start_date)` index).
- `kind=offers` → `[{ date, offerCount }]`: dates with at least `HOT_DAY_MIN_OFFERS` (3) non-deleted offers
  of any status (the TASK-069 rule, used only by the new-offer form). One grouped query on `offer.event_date`
  (uses the `offer(event_date)` index); gigs don't count.

Validation: `from`/`to` missing or empty → `REQUIRED`, not a real `YYYY-MM-DD` → `INVALID_VALUE`;
`from > to` or `to - from > 400` days → `to: INVALID_VALUE`; `kind` empty, repeated or unknown →
`kind: INVALID_VALUE`. Not on the accountant allowlist (403).

### Manual hot-day marks (TASK-071 2026-12-09)
Table `hot_day_mark` (date PK, `hot`, `set_by` → partner, `set_at`; migration `20261209120000_hot_day_mark`).
A mark overrides the **gig** rule (`kind=events`) only, for its date; marks are shared by all partners.
The offer rule (`kind=offers`, "hot offer date") ignores marks entirely: one grouped query with `HAVING`,
every item `source: "AUTO"` (owner 2026-12-09, TASK-071 follow-up).
- `PUT /api/hot-days/{date}` `{ hot }` → 200 `{ date, hot, setBy, setAt }` (upsert; `setBy` = caller, last
  writer wins). Invalid date → `date: INVALID_VALUE`; `hot` missing/null → `REQUIRED`, not a boolean →
  `INVALID_VALUE` (reported together).
- `DELETE /api/hot-days/{date}` → 204, idempotent (no mark is fine). Invalid date → `date: INVALID_VALUE`.
- `GET /api/hot-days/marks?from&to` → marks in the range, ascending (same range validation).
- `GET /api/hot-days?kind=events` items carry `source`: mark `hot=true` → listed with `MANUAL` and the real count (may be
  below 3, even 0); mark `hot=false` → omitted; no mark → the automatic rule, `AUTO`. Two queries: the grouped
  count for the whole range (no `HAVING`, at most ~400 groups, filtered in code) and one marks query.
- `emptyDatabase` (seed `--reset`, tests) deletes the marks before the partners (`set_by` is `RESTRICT`).

## Invoice rows (TASK-046, Invoicing v3 TASK-049)

Replace the TASK-045 event invoice status and prepayment (and, before that, the TASK-044 ready flag).
Payments are not tracked (TASK-049).

- Table `invoice_row` (event FK, `description`, `amount_cents` > 0 DB check, `status` enum
  `InvoiceRowStatus` NOT_SENT | SENT, `status_at`/`status_by` = last status change, `created_at`/`created_by`,
  `auto` = true only for the job's Loppulasku, exposed as `InvoiceRow.auto`).
  `created_by`/`status_by` are null for rows made by a migration, the seed/import or the final invoice job.
- `EventDetail.invoiceRows` (creation order). EventSummary/EventDetail derive (`src/domain/invoicing.ts`,
  api-contract "Invoicing v3"): `sentCents = Σ SENT`, `notSentCents = Σ NOT_SENT`,
  `uninvoicedCents = max(total − sent − notSent, 0)`, `balanceCents = total − sent` and `invoiceState`,
  first match wins:
  1. OPEN_INVOICES — any NOT_SENT row
  2. FULLY_INVOICED — sent ≥ total and total > 0
  3. NONE — upcoming (not played), or cancelled / total 0 without rows
  4. PARTLY_INVOICED — played (SOLD and start date before today in Helsinki, same rule as `played`) and
     sent < total; also a cancelled event with rows and sent < total
  Anything else → NONE (e.g. total 0 with only SENT rows). The `?invoiceState=` filter uses the same value.
- `POST /api/events/{id}/invoice-rows` (status default NOT_SENT), `PATCH /api/invoice-rows/{id}`,
  `DELETE /api/invoice-rows/{id}` → 200 EventDetail; status NOT_SENT | SENT (old READY / PAID → 400
  `INVALID_VALUE`); history `INVOICE_ROW_ADDED` / `INVOICE_ROW_UPDATED` / `INVOICE_ROW_REMOVED` with details
  `{ invoiceRowId, description, amountCents, status }` (UPDATED: `{ invoiceRowId, description, changes }`).
  SOLD and CANCELLED events; deleted → 409 `EVENT_DELETED`. Same-value PATCH = no-op (no history).
  The mutations lock the event row (ordered with the final invoice job).
- `GET /api/events?invoiceState=OPEN_INVOICES&invoiceState=PARTLY_INVOICED`: repeatable (any of the values);
  unknown value → 400 `INVALID_VALUE`.
- Migration `20261104120000_invoicing_v3`: READY → NOT_SENT, SENT / PAID → SENT (no rows deleted, at/by kept),
  adds `invoice_row.auto` (false) and `event.final_invoice_created_at` and makes `event_history.partner_id` nullable (automatic entries).
  Old history entries keep their READY / PAID texts.
- Earlier: migration `20261031140000_invoice_rows` converted the TASK-045 status + prepayment into rows.
- Seed/import: optional `invoiceRows` per event (status NOT_SENT | SENT, legacy READY → NOT_SENT and
  PAID → SENT); legacy `invoiceStatus`/`prepaymentCents` still accepted: prepayment > 0 → SENT
  "Ennakkomaksu"; READY → NOT_SENT, INVOICED / PAID → SENT "Lasku" for total − prepayment
  (`legacyInvoiceRows`); both on one event → validation error.

### Automatic final invoice "Loppulasku" (`src/invoicing/finalInvoiceJob.ts`)

- `server.ts` runs `runFinalInvoiceJob` at startup and every 15 minutes (`INVOICE_JOB_ENABLED=false` turns it
  off; tests never start the schedule and call `runFinalInvoiceJob(db, now)` with a fixed clock).
- Due when the event's last day (end date, else start date) has ended in Helsinki + 48 h, i.e. at
  00:00 Helsinki time three days after that day (`finalInvoiceDueAt`; e.g. 10 June → 13 June 00:00).
- For SOLD, non-deleted events with total > 0, `uninvoicedCents` > 0 and `final_invoice_created_at` null:
  one NOT_SENT row "Loppulasku" for `uninvoicedCents` (created/status by null, `auto: true`), history `INVOICE_ROW_ADDED`
  with `details.auto: true` and `partnerId: null`, and `final_invoice_created_at` set (not exposed in the
  API; `updated_at` unchanged). Once per event: deleting the row does not bring it back.
- Concurrency: each event in its own transaction that locks the event row `FOR UPDATE` and re-checks
  everything, so overlapping runs (two instances) create one row.

## Layout

```
prisma/            schema.prisma + migrations (never edit an applied migration; add a new one)
seed/              seed command, format (README.md), synthetic example
src/app.ts         Fastify app: cookies, auth gate, error handler, routes
src/auth/          Google OAuth + sessions
src/domain/        shared enums (CostType, TechnicalSetup…), dates, default cost lines,
                   event economics / year event sums (eventEconomics.ts), load-in switch (loadIn.ts)
src/events/         event data access (history, double-booking check, year events), input schemas, serializers
src/hotDays/       hot days (gig rule kind=events, offer rule kind=offers) + manual marks (TASK-071)
src/hours/         hour entries + loadHoursTotals (single source for /api/hours/totals and the year page)
src/import/        data import checks (domain, no photos) + ImportRun DTO (routes/import.ts, UC-035)
src/clients/       client lookup + name-uniqueness check (routes/clients.ts; soft delete, BR-100/101)
src/offers/        offers (routes/offers.ts): derived status/expired (BR-102), year summary (BR-106),
                   convert-to-event in one transaction (row lock + unique event.offer_id, BR-105; if the
                   offer's seller is an inactive partner, the converting partner becomes the event's
                   seller and producer, BR-111),
                   PublicOffer whitelist serializer (also OfferDetail.preview) and share tokens
                   (32 CSPRNG bytes, base64url; looked up by SHA-256, BR-104)
                   KPI card figures for GET /api/offers/stats (stats.ts, BR-122): one scan over the
                   non-deleted offers of all years (5 columns); months/years of createdAt and "today"
                   in Europe/Helsinki; open = PENDING and event date >= today; `year` optional (default
                   = current Helsinki year), year series cover year-3 … year+2
                   Optional year (2026-10-30, "Year is no longer global"): GET /api/offers without `year`
                   lists all years newest created first (summary over all non-deleted offers); with
                   `year` the old per-year list by event date. GET /api/people/{id}/cost-lines without
                   `year` = all years, newest event first, totals over all.
src/routes/publicOffers.ts  GET /api/public/offers/{token} and its token-scoped reference photos
                   (BR-108): the only non-auth routes besides /api/auth/*; noindex, 60 requests/min per IP
                   each (in-memory, 429 RATE_LIMITED); every photo miss is the same 404
src/purchaseOrders/ purchase orders (UC-033/034, BR-113…119): number slug + global sequence (number.ts),
                   freelancer link tokens (token.ts; the DB column default gives every new person one),
                   create / pay / unpay / cancel + serializers (store.ts), BR-118 lock checks (lock.ts),
                   request parsing for both create endpoints (input.ts), VAT / sound check
                   line amounts + their settings (amounts.ts)
src/routes/purchaseOrders.ts  partner PO endpoints (incl. manual create, po-eligible-lines)
                   + /api/people/{id}/freelancer-link(/regenerate)
src/routes/publicFreelancers.ts  public freelancer view + create PO (no session; noindex; shared limiter)
src/http/publicGuard.ts  noindex/no-store headers + per-IP limit for all public routes
src/partners/      partner status grant/revoke (UC-032): advisory-locked transaction, session revocation
src/references/    references/testimonials (routes/references.ts, BR-108): serializer, active list for
                   PublicOffer, photo responses from reference.image_data (private; ?v=imageVersion cached a
                   year, else no-cache + ETag; errors no-store; nosniff). Queries other than the photo routes
                   use `omit: OMIT_IMAGE_DATA` so lists never load the bytes
src/fileStore/     multipart upload into memory with size limit, content sniffing (PNG/JPG/WebP)
src/references/moveImagesToDb.ts  startup move of legacy UPLOAD_DIR photo files into reference.image_data
src/budget/        budget rows + loadBudget (single source for /api/budget and the year page); rows are
                   partner-managed (routes/budgetCategories.ts), removed = active false, values kept
src/http/errors.ts contract error format + zod → field codes (`parseInput`)
src/routes/        endpoints
test/              Vitest (integration tests use the test database)
```
