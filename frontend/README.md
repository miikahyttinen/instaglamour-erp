# Instaglamour ERP — frontend

React + TypeScript (strict) + Vite, React Router, TanStack Query, i18next (Finnish default,
English), MSW mocks, Vitest + React Testing Library, ESLint. Mobile-first (works at 375 px).

## Commands

```sh
npm install
npm run dev        # dev server on http://localhost:5173, proxies /api → http://localhost:3000 (configurable, see "Other ports")
npm run dev:mock   # same, but /api is answered by in-browser mocks + dev login shown
npm test           # Vitest (uses the same mocks through msw/node)
npm run lint       # ESLint (no warnings allowed) + TypeScript type check
npm run build      # production build into dist/
```

## Run with mocks (no backend needed)

```sh
npm install
npm run dev:mock
```

Open http://localhost:5173 and use the **dev login** form with a synthetic partner:
`partner.a@example.com`, `partner.b@example.com` (English) or `partner.c@example.com`.
Any other email shows "no access". The mock session lasts until the browser tab is closed.
People made partners on a person page (UC-032) can sign in too (mock allowed domain `example.com`);
a removed partner can't, and their open mock session gets 401 on the next request.

`dev:mock` just sets `VITE_USE_MOCKS=true VITE_DEV_LOGIN=true`. You can instead put these in
`.env.local` (gitignored; see `.env.example`) and run `npm run dev`.
"Sign in with Google" is a real page navigation and is not mocked — it needs the backend.

Try `/login?error=WRONG_DOMAIN` (or `NOT_A_PARTNER`, `SIGN_IN_FAILED`) to see the sign-in errors.

## Run against the backend

1. Start the backend on http://localhost:3000 (see `backend/`).
2. Make sure `VITE_USE_MOCKS` is not `true` (unset or `false` in `.env.local`).
3. For dev login set `VITE_DEV_LOGIN=true` here **and** `DEV_LOGIN_ENABLED=true` in the backend `.env`.
4. `npm run dev` and open http://localhost:5173. All `/api` calls go through the Vite proxy,
   so the session cookie is same-origin.

### Other ports

The dev server reads two optional variables (shell or `.env.local`; see `.env.example`).
Unset or empty means the default.

| Variable | Default | What |
|---|---|---|
| `VITE_API_PROXY_TARGET` | `http://localhost:3000` | Where the dev server proxies `/api` |
| `VITE_PORT` | `5173` | Dev server port (an invalid value stops the server with an error) |
| `VITE_AUTH_ALLOWED_DOMAIN` | unset | Optional (any `npm run` script, build time). The backend's `AUTH_ALLOWED_DOMAIN`, used only for the hint and a client-side check on the partner email field; unset = generic hint, the server checks. `dev:mock` sets `example.com`. Put the real domain only in `.env.local` (BR-090). |

```sh
VITE_API_PROXY_TARGET=http://localhost:3100 VITE_PORT=5273 npm run dev
```

`--port` on the command line still wins over `VITE_PORT`.

## Structure

| Path | What |
|---|---|
| `src/api/enums.ts` | Every code list from the contract / domain model (single source for the unions) |
| `src/api/types.ts` | Types for every shared object, request and response in `docs/api-contract.md` |
| `src/api/client.ts` | `apiRequest`, `ApiError` (`status`, `code`, `fields`), global 401 hook |
| `src/api/endpoints.ts` | Typed function per endpoint |
| `src/api/cache.ts` | Shared root query keys and `invalidateYearData()`: call it after every event, cost line, hours or budget mutation |
| `src/auth/` | `me` query, auth guard, sign-in page, `useSignedInPartner()` / `useSelectedYear()` |
| `src/layout/` | App shell (Layout v2.1): collapsible sidebar, phone drawer, sticky top bar with year selector + language / theme / sign out (desktop), `.page-container` |
| `src/reference/useReference.ts` | Reference data, loaded once per session and cached |
| `src/reference/roleNames.ts` | Role / cost type names and the role choices (see "Conventions") |
| `src/reference/partners.ts` | Partner pickers (UC-032): `activePartners(partners)` for new choices, `partnerOptions(partners, currentId)` = active partners + the record's current (possibly removed) partner by name. `reference.partners` itself keeps everyone, so names on old records still resolve. |
| `src/i18n/` | `fi.ts` / `en.ts` texts (glossary terms), label helpers for codes and errors |
| `src/lib/format.ts` | Money (cents), date, hours and percent formatting per language |
| `src/mocks/` | MSW handlers and synthetic data (browser worker + Node server for tests). All state is in `db` (`data.ts`); `resetMockDb()` resets every store. Event rules live in `eventStore.ts`, demo events in `eventSeed.ts`; tasks, hours and budget in `tasksStore.ts`, `hoursStore.ts`, `budgetStore.ts`; offers (with history, `offers.*` settings and partner phones) in `offerStore.ts` / `offerSeed.ts` (`db.offers`, seeded offers have fixed ids `…000601`–`…000608`). Budget rows (`/api/budget-categories`, `budgetCategoryHandlers` in `budgetHandlers.ts`) live in `db.reference.budgetCategories` (active rows only; removing drops the row there and keeps its amounts in `db.budget`). Omat / For me (`myEventsHandlers.ts`, GET /api/me/events) is derived from the event store |
| `src/features/<feature>/` | One folder per feature: `myEvents`, `events`, `clients`, `people`, `tasks`, `hours`, `budget`; pages, query hooks and the feature texts in `i18n.ts` (event texts are still in `src/i18n/fi.ts` / `en.ts`) |
| `src/features/offers/` | Offers (UC-028, UC-029, UC-031, see "Offers"): list `/offers`, new offer `/offers/new`, offer page `/offers/:id`, convert dialog; plus `OfferPreview` (shared customer view) and the public page `/o/:token` (see "Offer preview") |
| `src/features/events/` | Event list, new event, event page (costs, attachments, history, move/cancel/delete dialogs). Routes `/gigs`, `/gigs/new`, `/gigs/:id` (UI says "Keikat / Gigs"; API and code stay `event`); old `/events…` URLs redirect there with the query string and hash (`LegacyEventsRedirect`) |
| `src/features/hotDays/` | Hot days (contract "Hot days count gigs, not offers"): `useHotDaysOfYear` (Keikat list, one `GET /api/hot-days?kind=events` per selected year) + `HotDayFlame` / `HotDayFlameOf` (🔥 after the gig date; ≥ 3 sold gigs), `useHotDayCount` + `HotDayBadge kind="events" \| "offers"` (new gig and convert dialog: gigs; new offer: offers; `from = to = date`). Keys `['hot-days', kind, from, to]`: `events` invalidated by every event change (`invalidateYearData('events')`, incl. convert), `offers` by `refreshAfterOfferChange`. No 🔥 on Tarjoukset. Mock: `mocks/hotDaysHandlers.ts` (`db.events` / `db.offers`) |
| `src/features/people/` | People register (UC-014) + partner status (UC-032): list with "Osakas" tag column and "Osakkuus" filter (`?partner=true\|false`, combines with `?active=`); person page with the Osakas switch (`PartnerStatus.tsx`: on = email dialog → `PUT …/partner`, off = confirmation → `DELETE …/partner`, own switch disabled), inline email, tag in the header. Partner changes invalidate `['people']`, `['reference']` (and `['me']` for oneself). Mock: `mocks/peopleHandlers.ts` (`person.partner` derived from `db.partners`) |
| `src/features/clients/` | Client register (UC-027): list + search + add, client page (inline name/notes, events, offers, delete), `ClientSelect` / `InlineClientSelect` ("–", clients, "New client…") used by the new event and new offer forms, the event page and the offer page. Mock: `mocks/clientHandlers.ts`; clients live in `db.events` (seed: Client A–C in `eventSeed.ts`), offers in `db.offers` |
| `src/components/` | Shared UI: `Button`/`IconButton`, `Card`, `StatTile`/`StatGrid`, `MiniBars`, `PageHead`, `SectionLabel`, `StatusTag`, `Notice`, `DataTable`, `ExcelTable` (+ `ColumnFilter`, `excelTableState`), `Dialog`, `Field`, `MoneyInput`, `Logo` (see "Design system") |
| `src/components/inline/` | Inline (save-on-blur) fields and `useInlineSave` (see "Inline editing") |
| `src/lib/hours.ts` | Hours input parsing / validation / formatting (shared by the hours feature and `InlineHours`) |
| `src/styles/` | `tokens.css` (all design tokens, dark + light), `fonts.css` (self-hosted fonts) |
| `src/styles.css` | Global + shared component styles (tokens only) |
| `src/theme/` | Dark/light theme: `useTheme()`, `setTheme()`, `initTheme()` |
| `src/styleguide/` | Dev-only `/styleguide` page |
| `src/assets/brand/` | Processed logos (generated, see "Logos") |
| `src/pages/` | Not-found page |
| `src/test/` | Test setup, `renderApp`, `eventFixtures` (synthetic events, `addMockClient`), `offerFixtures` (`addMockOffer`, `offerSummaryOf`), `testFile` for uploads |

## Conventions

- **Never** show the server's `message`; translate `error.code` and field codes with
  `apiErrorMessage()` / `apiFieldErrors()` from `src/i18n/labels.ts`.
- Code labels: `t('technicalSetup.SET_A')`, `t('logistics.OWN_VAN')`, `t('eventStatus.PLAYED')`,
  `t('eventHistoryType.MOVED')`, … A test fails if any code is missing in FI or EN.
- **Role / cost type names** (TASK-211, musician roles are data): always through
  `src/reference/roleNames.ts` — `const roleName = useRoleName(); roleName(type)` in components
  (configured roles from `reference.musicianRoles`, FI/EN by UI language, EN falls back to FI;
  fixed types OTHER_ROLE / internal / expense from `costType.*`; removed codes in old history from
  `legacyCostType.*`; unknown key → the key). Pure helpers take a `RoleNamer` (or `costTypeName(t,
  roles, code, lang)`). Public pages (no reference) use `publicTypeName` with the line's
  `typeNameFi/En`. New choices offer only active roles (`reference.costTypes.musicianRoles` /
  `personRoles`); a field's current inactive value stays listed via `withCurrentRoles`. Role keys
  are plain strings (`RoleKey`); `isMusicianRole` = anything but an internal role / expense.
- Money is integer cents end to end; format with `formatMoney(cents, lang)` and parse input
  with `parseMoneyToCents(text, lang)`.
- Pages below the guard read the year with `useSelectedYear()`; change it only through
  `useUpdateMe()` (it saves via `PATCH /api/me`).
- Mocks and tests use synthetic data only ("Partner A", "Person 1", "Venue X", `@example.com`,
  round dummy amounts). No real names, domains or business numbers (BR-090).
- To add mocks for a new contract section, add a handler array in `src/mocks/handlers.ts`
  and include it in `handlers`.
- Upload tests use Node's `FormData`/`File` (set in `src/test/setup.ts`) because Vitest's
  jsdom → Node fetch bridge drops file names and bytes. Create test files with `testFile()`.
- With mocks on, attachment downloads are fetched and opened as a blob URL (the mock
  service worker can't answer a plain navigation). Against the backend they are normal links.

## Design system

Spec: `docs/design.md`. Open **http://localhost:5173/styleguide** (`npm run dev:mock`, no sign-in
needed) to see every token and component in both themes, at any width. It is the reference for
screen work: if a screen needs something the styleguide doesn't show, add it to the shared
components and the styleguide first. The page exists only on the dev server (not in the nav, not in
production builds) and its texts are English on purpose.

### Rules for screens

- **No colours, font names or magic sizes in feature CSS.** Use the tokens below. If a token is
  missing, add it to `src/styles/tokens.css` (both themes) and the styleguide.
- Prefer the components. For a hand-written element use the shared classes listed below.
- Write titles and labels in normal case in i18n and JSX; CSS makes them uppercase
  (tests and screen readers see the normal-case text).
- Icons: `lucide-react`. The app sets 16 px / stroke 1.5 for all icons (`LucideProvider` in
  `App.tsx`); pass `size` only for exceptions (sidebar items use `--icon-nav` 18 via CSS, ☰ uses 20). Icons are `aria-hidden`
  automatically; give icon-only buttons a label (`IconButton label=…`).
- Status colour only means status: Sold/Played = `info`, Done/Paid = `ok`, Overdue / Not fully
  staffed / contract warnings = `warn`, Cancelled/Deleted = `danger` (or `muted`).
- Breakpoints: phone first; `min-width: 600px` (tablet: dialogs centred, 2-column forms, tables
  instead of compact phone rows); `min-width: 900px` (desktop: sidebar instead of the ☰ drawer);
  `min-width: 1200px` (`lg` StatGrid spans).
  `useMediaQuery(TABLET_QUERY)` / `useMediaQuery(DESKTOP_QUERY)` / `useMediaQuery(WIDE_QUERY)` from
  `src/lib/useMediaQuery.ts` give the 600 / 900 / 1200 px breakpoints in JS (don't write your own copies of the query).
  **Breakpoints are viewport widths, and from 900 px the sidebar takes 232 px (64 collapsed).**
  At 900 px the content column is only about 590 px wide (900 − 232 − 2 × 40), narrower than a
  600 px phone/tablet layout. Check every screen at 900 px with the sidebar expanded.
- Pages: one `<PageHead>` (its `h1` is the page title), content directly on the page
  background; cards and tables bring their own surface. `.page` is transparent.
- Touch targets stay ≥ 44 px on phones (`--control-h` is 44 px on phones, 36 px on desktop).

### Layout v2: app shell and spacing rules

- **Shell** (`src/layout/AppShell.tsx`, Layout v2.1). Desktop: `Sidebar` (variant `rail`) on the
  left with the logo, icon nav and, bottom-left, only the collapse / expand toggle (no divider
  line). A sticky top bar shows the current section (left) and, on the right, the year selector
  followed by `TopbarControls`: language (shows the current code, e.g. `FI`) · theme · sign out,
  as `IconButton`s whose accessible name is also the tooltip; sign out is additionally described
  by "Kirjautuneena: <name>" / "Signed in as <name>" (`aria-describedby` + `title`). Phone: a
  sticky top bar with ☰, the logo and the year only; ☰ opens `NavDrawer` with the same
  `Sidebar` (variant `drawer`, `account` prop) whose bottom has language, theme, the signed-in
  name and sign out. The drawer is a modal dialog: it traps focus, closes on Esc, a backdrop
  click, navigation or the X, and returns focus to ☰. There is no bottom nav. Shared texts for
  both placements: `useAccountLabels()` (`src/layout/accountLabels.ts`).
- Collapse state: `localStorage['ig-sidebar']` = `expanded` | `collapsed`
  (`useSidebarCollapsed()`, try/catch). When collapsed, labels are visually hidden (they stay the
  accessible names) and appear as a CSS tooltip from `data-tooltip`.
- **Every route renders inside `.page-container`** (AppShell). It is left-aligned at the sidebar
  edge, has `--page-pad` on both sides and `--space-5` / `--space-6` (desktop) above, and uses the
  **full width** up to the window edge (no `--content-max` cap since TASK-148; the top bar spans
  the same width). **Don't add your own max-width or side padding on a page.** Everything shares
  one left edge. Forms, notes and single-record field groups keep their own readable max width
  (e.g. `--client-form-w`, the new offer form, the new event form grid capped at `--content-max`).
- Vertical rhythm comes from the components: `PageHead`, `SectionLabel`, `.divider` and
  `StatGrid` use `--section-gap` (32 → 40). Don't add extra margins between sections; if a
  screen needs a different gap, use `--section-gap` / `--grid-gap` / `--space-*`.
- Grids of tiles/cards: `StatGrid` + `span` (see below). Use `--grid-gap` for hand-made grids.
- Compact density (TASK-175, design.md → "Compact density"): tight tokens above; phones show
  tables as **compact rows** (line 1: `primary` title + `phoneMain` figure; line 2: the other cells
  as small "LABEL value" items), never as cards. `FieldList` is label | value at every width
  (104 px label column on phones); `FieldPair` puts two small fields side by side once the list is
  ≥ 680 px wide.
- Tables: the cell x-padding is `--cell-pad-x` (= `--card-pad`), so the first column lines up with
  the content of cards above. Header and body padding are identical. Numeric columns: `numeric`
  (right, tabular). Rows are at least `--row-h` 48 px.
- Forms / inline fields: wrap a section's fields in `<FieldList>` to get one label column
  (`--label-w` 160 px; `labelWidth="sm" | "lg"`). Quiet inline values start exactly at the
  label's / column header's left edge; only the hover / focus outline extends into the gutter
  (`--inline-pad-x` + 1 px), so give inline fields at least 9 px of room on the left. Cards and
  table cells already have it.

### Tokens (`src/styles/tokens.css`)

| Group | Tokens |
|---|---|
| Colour | `--bg`, `--surface`, `--surface-2`, `--border`, `--border-strong`, `--text`, `--text-muted`, `--label`, `--accent`, `--accent-contrast`, `--backdrop` |
| Status | `--info-fg/-bg/-border`, `--ok-fg/-bg/-border`, `--warn-fg/-bg/-border`, `--danger-fg/-bg/-border` |
| Font | `--font-sans` (Afacad), `--font-mono` (JetBrains Mono) |
| Type size | `--fs-meta` 10, `--fs-label` 10, `--fs-small` 12, `--fs-body` 14, `--fs-lg` 16, `--fs-figure` 20, `--fs-title` 20→22, `--fs-display` 32 (customer document title) (px; → = desktop) |
| Type other | `--lh-tight` 1.15, `--lh-body` 1.5, `--ls-label` (0.14em), `--ls-title`, `--fw-regular`, `--fw-medium`, `--fw-bold` |
| Spacing | `--space-1` … `--space-7` = 4/8/12/16/24/32/48 px |
| Layout | `--page-pad` 12→24, `--page-pad-top` 12→16, `--section-gap` 20→24, `--card-pad` 12→14, `--grid-gap` 8→12, `--stack-gap` 8, `--content-max` 1200 (new event form grid + styleguide only; pages are uncapped), `--label-w` 160, `--doc-max` 880 (customer document width) |
| Table | `--row-h` 36, `--cell-pad-y` 6, `--cell-pad-x` (= `--card-pad`), `--list-row-pad-y` 6 (phone rows) |
| Shape / size | `--radius` (2 px, the max), `--hairline` (1 px), `--tap` 40, `--control-h` 40→32, `--inline-pad-x` 8, `--inline-num-trail` (space right of an inline money/hours unit), `--icon` 16, `--icon-nav` 18, `--icon-stroke` |
| Shell | `--topbar-h` 48, `--sidebar-w` 232, `--sidebar-w-collapsed` 64, `--drawer-w` min(280 px, 85vw), `--nav-item-h` 40→34 |
| Motion | `--dur` 200 ms, `--ease`. Always add a `prefers-reduced-motion: reduce` override. |
| Stacking | `--z-topbar` 20, `--z-sidebar` 30, `--z-drawer` 40, `--z-popover` 45 (table filter popover), `--z-dialog` 50 |
| Grid spans | `--span`, `--span-sm`, `--span-md`, `--span-lg` (registered, not inherited; see `StatGrid`) |


### Components (`src/components/`)

| Component | Props | Notes |
|---|---|---|
| `Button` | `variant?: 'ghost' \| 'primary' \| 'danger'` (ghost), `size?: 'md' \| 'sm'`, `block?`, `icon?: LucideIcon`, + all `<button>` props | `type="button"` by default. One primary per view at most. |
| `buttonClass(style)` | same `variant/size/block/className` | From `buttonClass.ts`: button look for `<a>` / `<Link>`. |
| `IconButton` | `icon`, `label` (required: aria-label + tooltip), `variant?: 'plain' \| 'ghost'`, `text?` (short visible code), + `<button>` props | Edit/remove in rows, toolbars. |
| `PageHead` | `title`, `subtitle?` (mono line), `actions?`, `children?` (above the title, e.g. back link) | `h1` + divider. |
| `SectionLabel` | `as?: 'h2' \| 'h3' \| 'p'` (h2), `id?`, `children` | Mono label above a group. |
| `Card` | `as?: 'section' \| 'div' \| 'article'`, `label?`, `title?` (h2), `actions?`, `flush?` (no padding), `span?: GridSpan` | Surface panel, `--card-pad`. A `DataTable` in a `flush` card loses its own frame. |
| `StatTile` | `label`, `value`, `caption?`, `secondaryValue?`, `secondaryCaption?`, `bars?: MiniBar[]`, `barsLabel?`, `barsCaption?`, `span?: GridSpan` | A `region` named by `label`. Wrap tiles in `StatGrid`. |
| `StatGrid` | `children`, `className?` | **12-column grid**, gap `--grid-gap`, rows stretch (equal heights per row), margin-bottom `--section-gap`. Children: `StatTile` / `Card` with `span`, or any element with `style={spanStyle(span)}`, or CSS `--span*` on the children. |
| `GridSpan`, `spanStyle()` | `grid.ts`: `number` (all widths) or `{ base?, sm?, md?, lg? }` (< 600 / ≥ 600 / ≥ 900 / ≥ 1200 viewport) | A missing breakpoint falls back to the next smaller one. No span = 12 / 6 / 6 / 3. Example: `span={{ base: 6, sm: 4, lg: 2 }}` = 2, 3, then 6 per row. CSS version: `.my-grid > * { --span: 6; --span-lg: 3; }`. |
| `FieldList` | `labelWidth?: 'sm' \| 'md' \| 'lg'` (120 / 160 / 200 px), `className?`, `children` (`Field`s / inline fields) | Phones: label above. From 600 px: label column + control column; hint/error under the control; checkbox groups put their legend in the label column. |
| `MiniBars` | `bars: { label, value, current?, valueText? }[]`, `label` (accessible name), `showLabels?` (true), `height?: number \| string` (48 px; a number is px, a string any CSS length), `compact?` (bar area `--space-6` 32 px, for tiles with a secondary figure) | Bar labels must be unique. Screen readers get a "label: valueText" list. |
| `StatusTag` | `tone?: 'info' \| 'ok' \| 'warn' \| 'danger' \| 'muted'` (muted), `children`, `title?` | Event statuses: use `EventStatusTag` (events feature). |
| `Notice` | `tone?: 'info' \| 'ok' \| 'warn' \| 'danger'` (info), `role?: 'alert' \| 'status' \| 'note'`, `children` | Same as `.notice` / `.notice-*`. |
| `DataTable<T>` | `columns`, `rows`, `rowKey`, `caption` (required, visually hidden unless `showCaption`), `empty?`, `cardsOnPhone?` (true), `cardsBelow?: 'sm' \| 'lg'` (`sm` = compact rows below 600 px; `lg` = below 1200 px, for wide tables that would scroll next to the sidebar at 900–1199 px), `rowClassName?`, `footer?` (`<tr>`s), `className?`. From 600 px the table is `width: 100%` and doesn't scroll sideways: text cells and header titles wrap between words (hyphenated only if needed), `.num` and `.tag` stay on one line; give date columns a page class with `white-space: nowrap` | Column: `key`, `label`, `cell(row)`, `header?`, `numeric?`, `primary?` (row title on phones; a link in it makes the whole row tappable), `phoneMain?` (main figure / tag at the end of the title line on phones), `phoneBare?` (phone line 2 without the label), `hideOnPhone?`, `sort?: 'asc' \| 'desc'`, `onSort?` (makes the header a sort button; caller owns the sort state), `className?`. |
| `ExcelTable<T>` | see "ExcelTable" below | Excel-style list: sort + per-column filter popovers, column priorities (no sideways scroll), URL state, compact phone rows + filter sheet. Use it for the year lists (offers, events). |
| `Dialog` | `title`, `onClose`, `children` | Bottom sheet on phones, centred from 600 px. Put buttons in `<div className="form-actions">`. |
| `Field` | `label`, `error?`, `hint?`, `children(fieldProps)` | Spread `fieldProps` on the native `input`/`select`/`textarea`; they are styled globally. |
| `MoneyInput` | `value`, `onChange`, + field props | Euro input; the € sits inside the field, so it ends at the same right edge as other fields. |
| `Logo` | `size?: 'header' \| 'large'`, `theme?` (override), `className?` | White in dark, black in light. |

### Inline editing (`src/components/inline/`, NFR-8)

Existing items are edited in place: no Edit/Save buttons. Import everything from
`components/inline`. See every component and state on `/styleguide` → "Inline editing".

Behaviour (same for all): the field looks like a quiet value (hairline on hover, always on touch
screens; input style on focus). **Blur saves**, Enter saves single-line fields (Ctrl/Cmd+Enter in
`InlineTextarea`), **Esc** restores the last saved value. Unchanged values are not sent (`"1000"`
equals `1000,00 €`). Selects, checkboxes, switches and checkbox groups save **on change**.
Client-side checks run first (same `FieldCode`s as the API); invalid values are not sent.
States: saving (spinner), saved (ok check, 1.5 s), error (danger border + translated message
under the field; the typed value stays; the next blur retries). "Label: saved" / "Label: error" is
announced in a polite live region. While a save runs the field stays editable; a newer value is
saved right after. When the `value` prop changes (refetch), an unedited field follows it.

Common props (`InlineBaseProps<T>`):

| Prop | Type | Notes |
|---|---|---|
| `label` | `string` (required) | Visible mono label; `hideLabel` makes it visually hidden (table cells) but it stays the accessible name. |
| `value` | per component | The **saved** value from the server. |
| `onSave` | `(next) => Promise<unknown>` (required) | Return the API call. Reject (`ApiError`) → error state. Do cache invalidation / warnings / notices in here. |
| `validate?` | `(next) => FieldCode \| null \| undefined` | Extra client-side check after parsing. |
| `field?` | `string` | API field name: which code to show from a `VALIDATION_ERROR` (default: the first one). Other errors show `errors.<code>`. |
| `disabled?`, `hint?`, `className?`, `hideLabel?` | | |

| Component | Value / extra props | Parsing & checks |
|---|---|---|
| `InlineText` | `value: string` with `required`, else `string \| null`; `maxLength?`, `placeholder?`, `autoComplete?`, `type?: 'text' \| 'email'`, `fieldMessages?: Partial<Record<FieldCode, string>>` (field-specific texts, e.g. DUPLICATE on an email; used for client checks and this `field`'s server code) | Trimmed. Empty → `REQUIRED` or `null`. Too long → `TOO_LONG`. |
| `InlineTextarea` | as `InlineText` + `rows?` (2; grows with content in Chrome) | Enter = new line; Ctrl/Cmd+Enter or blur saves. |
| `InlineMoney` | cents: `number` with `required`, else `number \| null`; `placeholder?` | Euro text ↔ cents via `parseMoneyField` / `centsToInput` (FI `1 234,50`, EN `1,234.50`). `NEGATIVE_AMOUNT`, `INVALID_VALUE`, `REQUIRED`. Re-formats on language change. |
| `InlineHours` | `value: number`; `placeholder?` | `lib/hours.ts`: 0.25…24 in 0.25 steps else `INVALID_HOURS`; empty `REQUIRED`. |
| `InlineDate` | `YYYY-MM-DD`: `string` with `required`, else `string \| null`; `min?`, `max?` | Native date input; saves on blur/Enter. `REQUIRED` / `INVALID_DATE`. |
| `InlineSelect<V>` | `value: V`, `options: { value: V; label; disabled? }[]` (`V` = `string \| number \| null`) | Saves on change. Include the current value; `{ value: null, label: '–' }` for none. |
| `InlineCheckbox` / `InlineSwitch` | `value: boolean` | Saves on change. Switch has `role="switch"`. |
| `InlineCheckboxGroup<V>` | `value: V[]`, `options: { value: V; label }[]` (`V extends string`) | Saves the whole list (in `options` order) on each change. |

`InlineMoney` / `InlineHours` draw their unit (€ / h) inside the field, so they end at the same right
edge as the other inline fields. To line a plain (read-only) number up digit-for-digit with them, put
it in the same column with class `inline-num-value` (right-aligned, tabular, padded by
`--inline-num-trail`) and format it with a no-break space before the unit, like `formatMoney`.

```tsx
import { InlineText, InlineTextarea, InlineMoney, InlineHours, InlineDate, InlineSelect,
  InlineCheckbox, InlineSwitch, InlineCheckboxGroup } from '../../components/inline';

// One PATCH per field; invalidate in onSave.
const patch = (body: EventUpdate) => eventsApi.update(event.id, body).then(() => invalidateYearData(qc));

<InlineText label={t('eventForm.venue')} required value={event.venue} field="venue"
  onSave={(venue) => patch({ venue })} />
<InlineTextarea label={t('eventForm.notes')} value={event.notes} field="notes"
  onSave={(notes) => patch({ notes })} />
<InlineMoney label={t('eventForm.price')} required value={event.priceCents} field="priceCents"
  onSave={(priceCents) => patch({ priceCents })} />
<InlineHours label={t('hours.hours')} value={entry.hours} field="hours"
  onSave={(hours) => hoursApi.update(entry.id, { hours })} />
<InlineDate label={t('tasks.dueDate')} value={task.dueDate} field="dueDate"
  onSave={(dueDate) => tasksApi.update(task.id, { dueDate })} />
<InlineSelect label={t('costs.person')} hideLabel value={line.personId} field="personId"
  options={[{ value: null, label: '–' }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
  onSave={async (personId) => showWarnings((await costLinesApi.update(line.id, { personId })).warnings)} />
<InlineCheckbox label={t('people.active')} value={person.active}
  onSave={(active) => peopleApi.update(person.id, { active })} />
<InlineSwitch label={t('costs.loadIn')} value={line.joinsLoadIn === true}
  onSave={(joinsLoadIn) => costLinesApi.update(line.id, { joinsLoadIn })} />
// One choice or none (event page basic info; options from features/events/eventOptions.ts):
<InlineSelect<TechnicalSetup | null> label={t('eventForm.technicalSetup')} value={event.technicalSetup}
  field="technicalSetup" options={[{ value: null, label: NONE_LABEL }, ...technicalSetupOptions]}
  onSave={(technicalSetup) => patch({ technicalSetup })} />
<InlineSwitch label={t('eventForm.houseTechnician')} value={event.houseTechnician} field="houseTechnician"
  onSave={(houseTechnician) => patch({ houseTechnician })} />
// Multi-choice list (no current use in the app; see /styleguide):
<InlineCheckboxGroup label="…" value={selected} options={codes.map((c) => ({ value: c, label: t(`ns.${c}`) }))}
  onSave={(next) => save(next)} />

// Budget row (PUT the whole row) in a table cell:
<InlineMoney label={`${t('budget.budgeted')}, ${name}`} hideLabel value={row.budgetedCents}
  field="budgetedCents" onSave={(budgetedCents) => budgetApi.put(row.id, { ...row, budgetedCents })} />
```

(Names of APIs/keys above are illustrative; use the real ones of your screen.)

Read-only values (deleted event, other partners' entries): render plain text, or pass `disabled`
(looks like a muted value).

**Custom control** (only if no component fits): `useInlineSave({ value, save, toDraft?, parse?,
validate?, equals?, field?, disabled?, formatKey? })` → `{ draft, setDraft, commit(draft?), revert,
status, error, dirty }`, rendered in `InlineFieldFrame` (`label`, `hideLabel?`, `hint?`, `status`,
`error`, `disabled?`, `multiline?`, `children(controlProps)`). For text-like inputs spread
`textControlProps(state, multiline?)` (value, onChange, blur/Enter/Esc). `InlineStateIcon` and
`InlineAnnouncer` are the indicator and live region alone; `inlineErrorMessage(t, error, field?)`
gives the translated message. Texts: `inline.*` in `src/i18n/fi.ts` / `en.ts`.

Theme in code: `useTheme()` → `{ theme, setTheme, toggleTheme }` (`src/theme/theme.ts`).
Shell parts in `src/layout/`: `Sidebar` (rail / drawer), `NavDrawer` (modal drawer, uses
`useFocusTrap` from `src/lib/`), `sidebarState.ts`, `navItems.ts` (`NAV_ITEMS`,
`activeNavItem(pathname)`), `YearSelector`, `ThemeToggle` and `LanguageButtons` (sign-in page).

### ExcelTable (`src/components/ExcelTable.tsx`, docs/design.md "Excel-style tables")

The shared Excel-style list (Tarjoukset, Keikat). Keikat opens with a default Tila filter (Myyty + Soitettu) that is not written to the URL until the filters are changed (`useDefaultStatusFilter` in `EventListPage`). See it on `/styleguide` → "Excel table".

**Paging (TASK-193):** `ExcelTable` and `DataTable` take an optional `paging` (`{ page, pageSize, onPageChange }`) and then show one page of the filtered + sorted rows with the shared `Pager` under the table (footer totals still get every filtered row). Pages use `useUrlPaging(PAGE_SIZE, resetKey?)` from `components/pagination.ts`: `?page=N` (omitted for 1), back to page 1 when any other URL parameter (or `resetKey`) changes. Page sizes are the constants in `pagination.ts`.

- **Header:** title = sort button (`aria-sort`, same icons as `DataTable`) + a **filter icon** on
  filterable columns. The icon is an accent, filled funnel while the column is filtered.
- **Filter popover** (≥ 600 px, `ColumnFilterPopover`): a non-modal `dialog` under the icon
  (`position: fixed`, so the scroll box does not clip it; `--z-popover`). Search box when there are
  more than 8 values (`FILTER_SEARCH_MIN`), "Valitse kaikki" / "Tyhjennä" (check / uncheck the
  **visible** values), the checkbox list (distinct values of the rows left by the *other* filters +
  the selected ones, "(tyhjä)" last), OK / Peruuta. OK with every value checked removes the filter;
  OK is disabled while nothing is checked. Focus moves in (search or "Valitse kaikki"), Tab stays
  inside, Enter in the search / on a checkbox = OK, Esc / Peruuta / click outside = no change; focus
  returns to the icon.
- **Rows:** filters are client-side, AND across columns, OR inside a column; then the sort (empty
  values last in both directions, `tieBreak`, then the original order). A row count ("Näytetään 3 / 10")
  and **"Tyhjennä suodattimet"** appear above the table while a filter is on; when the filters hide
  every row a message + "Tyhjennä suodattimet" replaces the table.
- **Layout:** from 600 px the table is `width: 100%` and never scrolls sideways (no scroll box).
  Text cells wrap; `.num`, `.tag`, dates (page classes) and the header sort / filter controls stay
  on one line. Numeric columns right-aligned tabular. **Column priority** (`priority?: 1 | 2 | 3`,
  default 1 = always shown): priority 3 is hidden below 1400 px and priority 2 below 1100 px of
  **table container** width (`@container excel-table`, so the expanded / collapsed sidebar counts).
  Cells get `data-priority` and `.excel-prio-2` / `.excel-prio-3`. Hiding is CSS only: the filter and
  sort of a hidden column still apply, and "Tyhjennä suodattimet" clears them. A `footer` must add
  the same classes to its cells. Column className `excel-col-fit` makes a one-line column (date,
  money, tag, icon buttons) as narrow as its content so the text columns get the spare width;
  cell padding tightens where a tier only just fits (< 900, 1100–1199, 1400–1599 px). Phones (< 600 px): `DataTable`-style compact rows and a
  **"Suodattimet"** button (badge = number of filtered columns) that opens a bottom sheet with the sort
  (Järjestys / Suunta) and the filterable columns ("Kaikki" / "N valittu"); a column opens the same
  filter form, OK / Peruuta return to the list.
- **State** is controlled: `useUrlTableState({ defaultSort?, prefix? })` keeps it in the URL
  (`?sort=price&dir=desc&f.seller=<id>&f.seller=<id>&f.source=`; one `f.<column key>` per selected
  value, empty value = "(tyhjä)"; history entries are replaced; other parameters are kept).
  `useLocalTableState()` is the same in React state (styleguide, embedded tables).
- Page figures/tiles above the table are not affected (BR-082, BR-106): give them the unfiltered data.

```tsx
import { ExcelTable } from '../../components/ExcelTable';
import { useUrlTableState, type ExcelColumn } from '../../components/excelTableState';

const table = useUrlTableState({ defaultSort: { key: 'date', dir: 'asc' } });
const columns: ExcelColumn<Event>[] = [
  { key: 'name', label: t('…'), primary: true, sortValue: (g) => g.name, cell: (g) => <Link …>{g.name}</Link> },
  { key: 'seller', label: t('…'), sortValue: (g) => sellerName(g), filterValue: (g) => g.sellerId,
    filterLabel: (id) => partnerName(id), cell: (g) => sellerName(g) },
  { key: 'status', label: t('…'), sortValue: (g) => STATUS_ORDER.indexOf(g.status), filterValue: (g) => g.status,
    filterLabel: (code) => t(`eventStatus.${code}`), filterCompare: byOrder(STATUS_ORDER), cell: (g) => <EventStatusTag … /> },
  { key: 'performers', label: t('…'), filterValue: (g) => g.performerNames /* list: any match */, cell: … },
  { key: 'price', label: t('…'), numeric: true, sortValue: (g) => g.priceCents, cell: (g) => formatMoney(…) },
];
<ExcelTable {...table} caption={t('…')} columns={columns} rows={rows} rowKey={(g) => g.id}
  tieBreak={(a, b) => a.date.localeCompare(b.date)} footer={(visible) => <tr>…totals of visible…</tr>} />
```

| `ExcelColumn<T>` | Notes |
|---|---|
| `key` | Stable id: React key, sort key, URL filter key (`f.<key>`). |
| `label` | Header text, phone row label, filter names ("Suodata: <label>"). |
| `cell(row)` | Cell content. |
| `header?` | Custom header content (e.g. visually hidden "Actions"). |
| `numeric?`, `primary?`, `phoneMain?`, `phoneBare?`, `hideOnPhone?`, `className?` | As in `DataTable`. |
| `sortValue?(row)` | `string \| number \| null \| undefined`. Makes the column sortable. Numbers numeric, strings natural + case-insensitive; empty last. Use a display label for coded values so they sort as they read. |
| `filterValue?(row)` | `string \| null \| undefined \| string[]`. Makes the column filterable. Return a stable key (id / code); null, '' or [] = blank. A list matches when any value is selected. |
| `filterLabel?(value)` | Text of a value in the popover (default: the value). |
| `filterCompare?(a, b)` | Order of the values (default: by label). Blank is always last. |

| `ExcelTable` prop | Notes |
|---|---|
| `columns`, `rows`, `rowKey`, `caption` | `rows` = all rows of the view (after the page's own search); `caption` = table name (visually hidden). |
| `sort`, `onSortChange`, `filters`, `onFiltersChange` | The state: spread `useUrlTableState()` / `useLocalTableState()`. `filters` = `{ [columnKey]: string[] }`, `BLANK` = `''`. |
| `tieBreak?(a, b)` | Ties in the sorted column, and the order with no sort. |
| `rowClassName?(row)`, `className?` | Row class; class on the wrapper `.excel-table`. |
| `rowHref?(row)` | Whole-row click (TASK-207; also on `DataTable`): a click on the row outside its links / controls (`a, button, input, select, label, .inline-field, [data-row-click="ignore"]`…) navigates there; Ctrl / Cmd / Shift / middle click opens a new tab; no navigation while text in the row is selected; rows get `is-row-link` (pointer cursor), no tab stop. Hand-written rows: `useRowLink()` from `components/rowLink.ts`. |
| `footer?(visibleRows)` | `<tr>`s for `<tfoot>` from the filtered rows (totals). |
| `empty?` | Shown when `rows` is empty. |
| `emptyFiltered?` | Text when the filters hide every row (default "Ei suodattimia vastaavia rivejä."). |

Pure helpers in `excelTableState.ts` (for pages and tests): `filterRows`, `sortRows`, `applyTableState`,
`filterOptions`, `activeFilterCount`, `nextSort`, `readTableParams`, `writeFilterParams`.

**Accessible names (FI / EN; also for e2e):** filter icon button "Suodata: <column>" / "Filter: <column>"
(`aria-haspopup="dialog"`, `aria-expanded`; description "Suodatin käytössä" / "Filter on" while
active, plus class `is-active`); popover `dialog` with the same name; search box "Hae arvoja" / "Search values";
buttons "Valitse kaikki" / "Select all", "Tyhjennä" / "Clear", "OK", "Peruuta" / "Cancel"; checkboxes named
by the value, "(tyhjä)" / "(blank)"; group "Arvot: <column>" / "Values: <column>"; "Tyhjennä
suodattimet" / "Clear filters"; row count status "Näytetään N / M" / "Showing N / M". Phone: button
"Suodattimet" / "Filters"; sheet `dialog` "Suodattimet"; selects "Järjestys" / "Sort by" and "Suunta" /
"Direction" ("Nouseva" / "Laskeva"); one button per filterable column named by its label (description
"Kaikki" / "N valittu"); "Takaisin" / "Back"; "Valmis" / "Done". Texts: `table.*` in `src/i18n/fi.ts` / `en.ts`.

### Offer preview (`src/features/offers/OfferPreview.tsx`)

The customer view of an offer (UC-030, BR-104). Used by the public page `/o/:token` and by the
offer page preview (TASK-138). Presentational only: no fetching, no shell, **never a price**.

| Prop | Type | Notes |
|---|---|---|
| `offer` | `PublicOffer` (required) | Exactly the shape of `GET /api/public/offers/{token}` (`src/api/types.ts`). Only these fields are read; extra fields (price, disposition, ids…) are never rendered. The offer page passes `OfferDetail.preview` (the same payload). |
| `lang` | `'fi' \| 'en'` | Language of labels, the date (with weekday) and the reference quotes. Default: current UI language. |
| `titleLevel` | `1 \| 2` | Event name heading: `h1` (default, public page) or `h2` inside an app page; section labels are one level lower. |
| `logoTheme` | `'dark' \| 'light'` | Logo colour override (the public page passes `'light'` while printing). Default: current theme. |
| `className` | `string` | On the root `<article>`. |

Content: logo, "Offer" eyebrow, event name, client, date with weekday (`formatDateWithWeekday`),
venue + city, what's included (line breaks kept), then the Spotify button below it in one column
(no lineup: offers have none since 2026-12-08, the lineup is chosen on convert / new gig)
(`PublicOffer.spotifyUrl`, always set: one fixed link from the backend, not editable per offer;
only `http(s)` URLs are rendered; opens in a new tab), references (BR-108: one item per entry of the
`references` list — `ReferencePhoto` (the photo, or a neutral grey square with the author's initials
when `imageUrl` is null or fails to load; never an external image), the quote in the page language
(EN falls back to FI, then `lang="fi"` on the quote; line breaks kept) and the author; photo beside
the quote from 600 px of the preview's width, stacked below; hidden when `null` or empty), seller name / email (`mailto:`) / phone (`tel:`, hidden when `null`). Empty optional
parts are hidden. Columns come from a container query (≥ 600 px of its own width), so it fits
a phone, a full page and an app column. Texts: `offerPreview.*` and `publicOffer.*` in
`src/features/offers/offerPreviewI18n.ts`.

Accessible names: the `<article>` is named by the event name; regions "Event details"
(heading visually hidden), "What's included", "References", "Contact" (FI:
Tapahtuman tiedot, Tarjoukseen sisältyy, Referenssit, Yhteystiedot); the logo image
"Instaglamour"; link "Listen to the setlist on Spotify (opens in a new tab)".

**Public page `/o/:token`** (`PublicOfferPage.tsx`) is routed in `App.tsx` **outside**
`AuthProvider` and the shell, so its only request is the public endpoint. It defaults to the
browser language (FI/EN switch, not saved), follows the theme like the rest of the app (OS unless
this browser stored a choice), adds `<meta name="robots" content="noindex, nofollow">`, prints
in the light theme without the switch, and shows "Offer not found" (no details) for any 404.
With `npm run dev:mock` open `/o/demo-offer-0123456789abcdefghijklmnopqrstuvwxyzABCDEF` (full)
or `/o/demo-offer-minimal-0123456789abcdefghijklmnopqrstuvwxyz` (no references / phone);
any other token is not found. The mocks return the synthetic placeholder `MOCK_SPOTIFY_URL`
(`src/mocks/offerStore.ts`) as the fixed Spotify link; the real link lives only in the backend. The public mock looks the token up in `db.offers` and filters the
fields with `toPublicOffer` (`src/mocks/publicOfferHandlers.ts`), so a regenerated or deleted
offer's link is not found there either.

### Omat / For me (`src/features/myEvents/`, start page)

- **Omat / For me** (`/for-me`, first menu item, `User` icon; was "Omat keikat / My gigs" at
  `/my-gigs`, renamed in TASK-210) replaced the Year page on 2026-11-08; `/`, `/my-gigs` and `/year`
  redirect there and sign-in lands there (partners; accountants land on `/invoicing`). No year
  selector. Sections: Omat keikat (below), Omat tehtävät (`MyTasksSection.tsx`), Tarjoukset
  (`MyOffersSection.tsx`).
- **Omat tehtävät / My tasks** (TASK-210): `useTasks({ status: 'OPEN', ownerId: me })`, the same
  query key as the Tasks page with "only mine", so both share one cache; rows are `TaskRow` with
  `titleHref="/tasks"` (title as a link); the tasks CSS is scoped to `.tasks-scope` for both pages.
- **Tasks owner sort** (TASK-210, `src/features/tasks/taskSort.ts`): client-side on top of the API
  order; header button (≥ 600 px) cycles A–Ö → Ö–A → default, phones get a "Järjestys" select;
  stored in localStorage (`instaglamour.tasks.sort`).
- `GET /api/me/events` (`myEventsApi.list`, `useMyEvents`, key `['my-events']`, invalidated by every
  event / cost line change via `invalidateYearData('events')`). One `DataTable`: date (weekday,
  end date for multi-day gigs), gig link, venue · client, role chips (`myRoleLabel`: Tuottaja, cost
  type label, custom role = its description), "Miehitys kesken" tag. Phone rows: gig + tag, then
  date · venue · roles.

### Offers (`src/features/offers/`, UC-028 / UC-029 / UC-031)

- **Menu:** Tarjoukset / Offers is the second item (`/offers`), after Omat / For me.
- **KPI cards** (`OfferKpis.tsx`, `offerKpis.css`, BR-122, TASK-157): "Tarjoustilastot / Offer
  statistics" above the table, from `GET /api/offers/stats?year=` (`offersApi.stats`,
  `useOfferStats`; all years, ignore the table filters; invalidated with every offer change).
  Six cards: offers created (selected month of the last 6 completed, default latest), average value
  (by creation year), offers for the year by event date, open offers value (year … +3), open offers
  by event type, win rate (ring + per event type). Bars are buttons (`aria-pressed`, exact value in
  the accessible name and tooltip); clicking / Enter selects; selections reset when the year
  changes. Money `formatMoneyWhole`, percent `formatPercentWhole`; `–` for null. Grid by container
  width: 1 / 2 / 3 / 5 / 6 per row; narrow cards show years as `'26`. Mock: `offerStats()` in
  `mocks/offerStore.ts` (the demo seed spreads `createdAt` over the last months).
- **List** (`OfferListPage`): KPI cards (above), search (`?q=`, sent to the API) and an `ExcelTable` (see above):
  every column sortable (default event date ascending; ties by event date, then created), column
  filters for Asiakas, Paikka / kaupunki, Tila (incl. Vanhentunut; `offerStatus.ts`), Myyjä, Lähde,
  Tapahtumatyyppi, Lopputulos and Linkitetty keikka (luotu / ei), all client-side and in the URL
  (`f.status=EXPIRED`, `f.seller=<partner id>`, `f.source=` = blank, …). No filter dropdowns above the
  table (UC-028 change 2026-10-14).
  Source / event type / disposition are `InlineSelect`s. Linked event column (key `linkedEvent`): "Convert to event" (confirm
  dialog `ConvertDialog`, BR-105 fields) or the "Keikka →" link. Row actions: copy public link
  (fetches the offer for `sharePath`), delete (confirm). Deleted view with Restore.
- **Estimated price** (owner 2026-12-08): the offer's `priceCents` is labelled "Arvioitu hinta /
  Estimated price" everywhere (list column, offer page, new offer, client page offers, history).
  `event-draft` returns `priceCents: null` (type `EventDraft`); the convert dialog's Hinta starts
  empty and is required, with the offer's estimate as the field hint "Arvio: 1 000,00 €" (hidden
  when the offer has none).
- **New offer** (`NewOfferPage`): `ClientSelect` with "New client…", seller = me. No lineup / performers
  field (offers have no lineup, owner 2026-12-08; it is chosen in `ConvertDialog` / new gig). "What's included" is only sent when filled, so the server applies the setting
  default. There is no Spotify field: the link is fixed in the backend (contract 2026-10-15), and
  the mock answers `spotifyUrl` in POST / PATCH with 400 `fields.spotifyUrl = INVALID_VALUE`.
- **Offer page** (`OfferPage`): `OfferPreview` with `offer.preview` (the same payload as the
  public page) + internal panel: every field inline (NFR-8), price / source / event type /
  disposition, status, created / changed, history (`OfferHistory`). Actions: Copy public link
  (absolute URL from `sharePath` + `window.location.origin`; falls back to a read-only field when
  the clipboard is blocked), Regenerate link (confirm), Convert / Keikka →, Delete (confirm). A
  deleted offer is read-only with Restore only.
- **Event page:** "Tarjouksesta / From offer: <event>" (`EventOfferLink`) when `offerId` is set.
- Texts: `src/features/offers/i18n.ts` (`offers`, `offer`, `convert`, `newOffer`, `offerHistory`,
  code labels `offerSource`, `offerEventType`, `offerHistoryType`, `offerField`).
- **References** (`ReferencesPage`, BR-108, TASK-201): the Settings tab "Referenssit / References"
  (`/settings/references`, h2 inside the settings layout like the import tab; no button on the Offers
  page, no menu item). The old `/offers/references` URL redirects there. One card per reference in sort order (region "Referenssi N"):
  `ReferencePhoto` thumbnail + Add / Replace photo (a `<label>` button around a file input, PNG/JPG/WebP
  ≤ 10 MB checked in `referenceImageRules.ts`; 413/415 get photo-specific texts) + Remove photo
  (confirm); inline FI quote, EN quote, author, Active switch; Move up / Move down (POST reorder with
  all ids, optimistic, focus stays on the moved item); Delete reference (confirm); add form. Image URLs
  carry `?v=<imageVersion>` from the API (`referencesApi.imageUrl(id, imageVersion)`; the public
  `imageUrl` already includes it), so a replaced photo is never served from cache. Every change refreshes the
  offer queries (previews). Texts: `referencesI18n.ts`. Mock: `mocks/referencesStore.ts` /
  `referencesHandlers.ts` (`db.references`, four synthetic references, one inactive, no photos);
  the token-scoped public photo route is in `publicOfferHandlers.ts`.
- No email sync anywhere (BR-107).

### Shared classes (for hand-written markup)

| Class | Use |
|---|---|
| `.label` / `.meta` / `.mono` | Mono uppercase label (10 px) / mono caption (10 px) / mono text |
| `.muted`, `.small`, `.num`, `.visually-hidden` | Secondary text, 12 px text, right-aligned tabular number, screen-reader only |
| `.btn` + `.btn-ghost/-primary/-danger`, `.btn-sm`, `.btn-block`, `.icon-btn` | What `Button`/`IconButton` render. |
| `.segmented` | Toggle group of `<button aria-pressed>` |
| `.tag .tag-<tone>` | What `StatusTag` renders. For event statuses use `EventStatusTag` / `EventDeletedTag` (`src/features/events/EventStatusTag.tsx`; tones in `eventStatusTone.ts`). |
| `.notice .notice-<ok\|warn\|error\|danger>` | Message box |
| `.card`, `.stat-grid`, `.stat-tile`, `.section-label`, `.page-head`, `.divider`, `.field-list` | As the components |
| `.page-container` | The content container (AppShell renders it; do not nest another) |
| `.nav-item` (+ `.nav-item-label`, `data-tooltip`) | Sidebar item look (links and buttons) |
| `.table-wrap > table.data-table[.data-table-cards]` | Table look; for card mode give each `td` a `data-label`, `.cell-primary` for the card title, `.hide-phone` |
| `.form-row`, `.form-actions`, `.check-grid`, `label.check`, `.field-error`, `.field-hint` | Forms |
| `.back-link`, `.empty`, `.filters` | Mono back link above a title, empty-state line, filter bar (segmented + controls). Used by People / Tasks; new screens should prefer their own scoped class. |

### Theme

Dark and light (`<html data-theme>`). Default follows `prefers-color-scheme` (dark when unknown);
the header toggle stores an explicit choice in `localStorage['ig-theme']`. The inline script in
`index.html` applies it before first paint (keep it in sync with `src/theme/theme.ts`; a test
checks the key). Any element with `data-theme="dark|light"` re-themes its subtree (used by the
styleguide). In tests there is no `matchMedia` (= phone, dark); use `installMatchMedia()` from
`src/test/matchMedia.ts` to simulate desktop or an OS preference.

### Logos

`src/assets/brand/logo-{white,black}.png` (64 px tall = 2× header) and `-large` (160 px = 2× the
80 px sign-in logo), `public/favicon.png`, `public/apple-touch-icon.png`. Generated by
`scripts/make-logos.py` from the gitignored source JPGs in `frontend/assets/` (**never commit
the JPGs**). Needs Pillow, which is not a project dependency:

```sh
python3 -m venv /tmp/logo-venv && /tmp/logo-venv/bin/pip install Pillow
/tmp/logo-venv/bin/python scripts/make-logos.py [source-dir]
```

### Partner status (`src/features/people/PartnerStatus.tsx`, UC-032)

**Accessible names (FI / EN; also for e2e).** People list: tag "Osakas" / "Partner" (`.tag`) in the
"Osakas" / "Partner" column; filter `combobox` "Osakkuus" / "Partner status" with options "Kaikki" /
"All", "Osakkaat" / "Partners", "Muut" / "Others". Person page: `switch` "Osakas" / "Partner"
(own record: disabled, description "Et voi poistaa omaa osakkuuttasi." / "You cannot remove your own
partner status."); header tag "Osakas"; inline `textbox` "Google-sähköposti" / "Google email" (active
partner). Switch on → `dialog` "Tee osakkaaksi: <name>" / "Make partner: <name>" with the
"Google-sähköposti" textbox and buttons "Peruuta" / "Cancel", "Tee osakkaaksi" / "Make partner".
Switch off → `dialog` "Poista osakkuus: <name>" / "Remove partner status: <name>" with "Kirjautuminen
estyy heti." / "Sign-in stops immediately.", buttons "Peruuta" / "Cancel", "Poista osakkuus" / "Remove
partner status"; a 409 shows as an `alert` inside the dialog. Success notices: "<name> on nyt osakas." /
"<name> is now a partner.", "<name> ei ole enää osakas." / "<name> is no longer a partner.".

### Freelancer link (`src/features/freelancer/`, UC-033 / UC-034 A4, BR-113…BR-116)

- **Public page** `/f/:token` (`FreelancerPage`): outside the auth provider and the shell (like
  `/o/:token`); its only requests are `GET /api/public/freelancers/{token}` and
  `POST …/purchase-orders`. `<meta name="robots" content="noindex, nofollow">`. Logo, person name,
  FI/EN switch — default **Finnish**, the choice is remembered in `localStorage`
  (`ig-freelancer-lang`, `freelancerLanguage.ts`, try/catch for blocked storage). Theme follows the OS
  (`initTheme`).
- **Fees** (`DataTable`, full width, cards < 600 px): date, venue, role (type label; description for
  `OTHER` / `OTHER_ROLE`), fee, state. SELECTABLE rows have a checkbox (+ "Valitse kaikki" in the
  header); UPCOMING "Keikka on vielä tulossa"; ON_PO tag "Ostotilaus <number>"; PAID tag
  "Maksettu" (+ PO number). Order as the API sends it (newest event first).
- Sticky bar: "Valittu: n", "Yhteensä <sum>", **Luo ostotilausnumero** (disabled with nothing
  selected; double-click guarded by a ref). 201 → the PO goes to the top of **Ostotilaukset** (class
  `is-new`, tag "Uusi"), its fees show "Ostotilaus <number>" at once, then the view is refetched. 409
  `COST_LINE_NOT_ELIGIBLE` → warning, refetch; the ids in `details.costLineIds` are unselected and the
  other valid selections stay. 429 → "Liian monta pyyntöä…". 404 → "Linkkiä ei löydy" page.
- **Purchase orders**: one card per PO — number (mono; button "Kopioi numero <number>" → "Kopioitu"),
  Luotu, Summa, Tila tag (Avoin `info` / "Maksettu 16.10.2026 klo 14.32" `ok` / Peruttu `muted`) and
  its fees table ("Ostotilauksen <number> palkkiot").
- **Person page**: section **Freelancer-linkki** (`FreelancerLinkSection`): full URL in a read-only
  field, **Kopioi linkki** and **Luo uusi linkki** (confirm dialog; the old link stops working).
- `ApiError.details` carries the error body's `details` (e.g. `costLineIds`).
- Types: `src/api/purchaseOrderTypes.ts` (all PO shapes of the contract, re-exported from `types.ts`).
- Texts: `src/features/freelancer/i18n.ts` (`freelancer`, `freelancerLink`).
- **Mock:** `mocks/freelancerStore.ts` (`db.freelancer`: tokens, POs, events, running number) over
  the event store's cost lines — BR-114 eligibility, all-or-nothing creation, BR-116 number
  (`PERSON-1-0001`); handlers in `mocks/freelancerHandlers.ts`. Demo link (Person 1, a paid and a
  cancelled PO): `/f/demo-person-1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`. Rate limiting is not
  simulated (tests override the handler for 429).

### Purchase orders (`src/features/purchaseOrders/`, UC-034, BR-117…BR-119)

- **Nav:** "Ostotilaukset / Purchase orders" (icon `Receipt`) after Keikat; routes `/purchase-orders`
  and `/purchase-orders/:id` (`PurchaseOrdersRoutes`).
- **List** (`PurchaseOrderListPage`, `ExcelTable`, full width, cards < 600 px): Numero (link, card
  title), Freelancer, Luotu (date + time), Tapahtumat (event dates, comma-separated), Summa, Tila. Luotu and
  Tapahtumat are priority 2. Filters on Freelancer and Tila (client-side, `f.*` in the URL). Selected
  year = year of `createdAt` (server side). Default sort: Luotu, newest first.
- **Tila cell** (`PurchaseOrderStatusCell`): OPEN → **Merkitse maksetuksi** (one click; accessible
  name "Merkitse maksetuksi: <number>"; error under it, role `alert`); PAID → green tag
  "Maksettu 16.10.2026 klo 14.32" / "Paid 16 Oct 2026 14:32"; CANCELLED → grey tag "Peruttu". A 409
  `INVALID_STATUS_TRANSITION` says "Ostotilauksen tila on jo muuttunut" and refetches.
- **Search** ("Haku", `?q=` in the URL): sends only `q` (no `year`) → all years; hint "Haetaan
  kaikilta vuosilta" and the title drops the year while searching.
- **Log** ("Loki", table "Ostotilausten muutokset"): `GET /api/purchase-orders/events?limit=50` — time,
  number (link), event (Luotu freelancerin linkillä / Merkitty maksetuksi / Maksu peruttu / Peruttu:
  <reason>), actor (partner name, or "Freelancer" when `partnerId` is null).
- **PO page** (`PurchaseOrderPage`): number + status tag, actions (OPEN: Merkitse maksetuksi, Peru
  ostotilaus — dialog with required reason ≤ 500; PAID: Peru maksu — confirm dialog), facts
  (freelancer link to `/people/:id`, created, fee count, total, paid / cancelled info and reason), fee
  lines ("Ostotilauksen palkkiot": event date, venue, lineup, role, amount, "Avaa tapahtuma") with a total
  row, and the PO history ("Historia").
- **Event page cost list:** a line with `purchaseOrder` shows the tag link "PO <number>" (accessible name
  "Ostotilaus <number>"); person, budget, load-in switch, paid amount and pay / unpay / remove are
  disabled or hidden, with "Ostotilauksella <number>" (hint + `title`). The description stays
  editable. 409 `COST_LINE_ON_PURCHASE_ORDER` (line edits, event cancel / delete) → "Rivi on
  ostotilauksella <number>. Muuta ensin ostotilausta…" (`apiErrorMessage` reads
  `details.purchaseOrderNumber`). Event history lines of PO payments add "Ostotilaus <number>".
- After pay / unpay / cancel (`useApplyPurchaseOrder`): the PO is put in the detail and list caches,
  then every `['purchase-orders']` query, the event pages and the year data are refetched.
- Texts: `src/features/purchaseOrders/i18n.ts` (`purchaseOrders`); `formatTime` in `lib/format.ts`.
- **Mock:** one PO store, `db.freelancer` (`mocks/freelancerStore.ts`; creation there sets
  `CostLine.purchaseOrder`). Partner mutations in `mocks/purchaseOrderStore.ts` (pay: lines paid with
  the snapshot, `COST_PAID` with `purchaseOrderNumber`; unpay; cancel frees the lines) and handlers in
  `mocks/purchaseOrderHandlers.ts`. The cost line / event handlers return 409
  `COST_LINE_ON_PURCHASE_ORDER` per BR-118. Extra demo POs (Person 2 paid, Person 3 cancelled + open
  on a 20 March event, Person 4 paid in the previous year) come from `seedPartnerPurchaseOrders`. Test
  helpers: `src/test/purchaseOrderFixtures.ts`.

### Settings (`src/features/settings/`, TASK-186)

- **Nav:** "Asetukset / Settings" (icon `Settings`, cog), the last menu item; `/settings` →
  `/settings/lineups`. Tabs: **Kokoonpanot / Lineups**, **Roolit / Roles** (`/settings/roles`, see below),
  **Parametrit / Parameters**, **Referenssit / References**
  (`/settings/references`, `offers/ReferencesPage`; old `/offers/references` redirects) and
  **Tietojen tuonti / Data import** (`/settings/import`, the page below; always last). The old
  `/import` URL redirects there.
- **Lineups list:** `GET /api/lineup-templates` (no single GET: the editor picks from the list) —
  name, status tag, line count, gig count, sum of default amounts; inactive last and muted. "Uusi
  kokoonpano" asks the name inline, `POST`s it and opens `/settings/lineups/:id`.
- **Editor:** inline name (`PATCH name`, DUPLICATE inline), active switch (`PATCH active`), lines
  table (`LineupLinesTable.tsx`, the cost table's look: type select with the same groups,
  description, default amount, move up/down, remove, draft row). Every line change sends the whole
  list (`PATCH lines`), queued so quick edits build on the newest saved list. Delete only when
  `eventCount` is 0; 409 `LINEUP_IN_USE` in the dialog.
- **Gig create / offer convert:** lineup select = active reference lineups + "Oma kokoonpano", with a
  preview (lines, total default amount) under it (`events/lineupChoice.ts`, `events/LineupOptions.tsx`).
- **Mock:** `mocks/lineupHandlers.ts`; lineups live in `db.reference.lineupTemplates` (all, incl.
  inactive); `/api/reference` lists the active ones. Gig create follows BR-020/021 (revised).
  Line field errors use keys `lines[i].<field>` (the UI shows the first field error).
- **Roles tab** (`RolesPage.tsx`, TASK-211): `GET /api/musician-roles` (all roles with usage) —
  ↑ / ↓ (`PUT /api/musician-roles/order` with every key; focus stays on the moved role), inline FI /
  EN names (`PATCH`, DUPLICATE / REQUIRED / TOO_LONG inline; empty EN → `null`), usage counts,
  Aktiivinen switch (`PATCH active`, inactive rows muted), Poista only when unused (confirm dialog,
  409 `ROLE_IN_USE` shown there), add form (`POST`, FI required). Every change refetches
  `['reference']`, so names and the offered roles follow everywhere; cost line changes refetch the
  usage counts (`rootKeys.musicianRoles` in `invalidateYearData('events')`). Mock:
  `mocks/musicianRoleHandlers.ts` + `musicianRoleStore.ts` (roles in `db.reference.musicianRoles`,
  seed `musicianRoleSeed.ts` = the 13 former code-list roles; `/api/reference.costTypes` derives
  the active keys; cost line / lineup / person role validation requires active roles for new uses).

### Data import (`src/features/dataImport/`, UC-035, BR-120/121)

- **Nav:** Settings → "Tietojen tuonti / Data import" tab; route `/settings/import` (old `/import` redirects).
- **File:** chooser (`.json`) or drag & drop on the dashed box; shows name and size. Files over 10 MB
  are rejected in the browser (`IMPORT_MAX_BYTES`), non-`.json` drops too. The file is read as text and
  parsed with `JSON.parse` (parse error → message); the parsed document is the request body, the file
  name goes to `filename` (≤ 200).
- **Tarkista / Check:** `POST /api/import?dryRun=true` → table per data type (Luodaan / Päivitetään /
  Ohitetaan + total). **Tuo / Import** is enabled only after a successful check of the file chosen now
  (choosing another file or importing resets it). Confirm dialog → `POST /api/import` → result table
  (Luotu / Päivitetty / Ohitettu) + success message; then `queryClient.invalidateQueries()` (all data).
- **Errors:** 400 `VALIDATION_ERROR` → every `details.errors` item in a scrollable monospace list;
  413 `FILE_TOO_LARGE` → message.
- **Tuontihistoria / Import history:** `GET /api/import/runs` — time, partner (reference data), file,
  created / updated / skipped summed; "Näytä erittely" expands the non-zero counts per data type.
- Types: `src/api/importTypes.ts`; logic (file reading, totals, size format): `importLogic.ts`.
- **Mock:** `mocks/importHandlers.ts` + `mocks/importStore.ts` (reset by `resetMockDb`). It does not
  change the other mock stores: it remembers imported items by natural key (re-import → skipped;
  changed people / templates / settings → updated) and logs real imports. Validation (synthetic):
  `partners` required, partner emails must be `@example.com`, any `references[].image` is rejected.
