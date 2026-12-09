# Design system

- **Status:** Approved (project owner, 2026-10-04)
- **Reference:** a local screenshot `design_help.png` (NOT in git — it contains real names; never copy any text or data from it).

## Character
Dark, minimal, editorial. Near-black surfaces, thin hairline borders, sharp corners, no shadows,
lots of space. Big bold uppercase page titles; tiny uppercase **monospace** labels with wide letter
spacing; numbers large and bold. Colour is used only for status.

## Typography
| Use | Font | Style |
|---|---|---|
| All text, headings, numbers | **Afacad** (self-hosted, e.g. `@fontsource/afacad`) | |
| Page title | Afacad 700 | uppercase, ~28–32 px desktop / 24 px phone, tight letter spacing |
| Big figures (stat tiles) | Afacad 700 | 24–28 px |
| Body / table cells | Afacad 400–500 | 14–15 px |
| Labels, table headers, buttons, status tags, small meta lines | monospace (e.g. `@fontsource/jetbrains-mono`, fallback `ui-monospace`) | 10–11 px, uppercase, letter-spacing 0.12–0.16em |

## Colour tokens (CSS custom properties on `:root[data-theme]`)
| Token | Dark | Light |
|---|---|---|
| `--bg` | `#0a0a0a` | `#fafafa` |
| `--surface` (cards, table) | `#141414` | `#ffffff` |
| `--surface-2` (table header, inputs hover) | `#1c1c1c` | `#f2f2f2` |
| `--border` (hairlines) | `#2e2e2e` | `#e0e0e0` |
| `--border-strong` (inputs, buttons) | `#4a4a4a` | `#bdbdbd` |
| `--text` | `#f2f2f2` | `#0a0a0a` |
| `--text-muted` | `#9a9a9a` | `#5c5c5c` |
| `--label` (mono labels) | `#858585` | `#6b6b6b` |
| `--accent` (primary emphasis, active bar) | `#ffffff` | `#0a0a0a` |
| `--accent-contrast` | `#0a0a0a` | `#ffffff` |
| `--info-fg` / `--info-bg` / `--info-border` | `#6ea8ff` / `#121c2e` / `#1e3b6a` | `#1d4ed8` / `#eaf1ff` / `#bcd0f5` |
| `--ok-fg` / `--ok-bg` / `--ok-border` | `#34d399` / `#0b251c` / `#0c533b` | `#047857` / `#e7f6ef` / `#a7dcc4` |
| `--warn-fg` / `--warn-bg` / `--warn-border` | `#fbbf24` / `#2a2210` / `#5c4a14` | `#a16207` / `#fdf6e3` / `#ecd9a3` |
| `--danger-fg` / `--danger-bg` / `--danger-border` | `#f87171` / `#2a1212` / `#5c1f1f` | `#b91c1c` / `#fdecec` / `#f0b4b4` |

Contrast must meet WCAG AA for text in both themes. (`--label` dark raised from #7a7a7a to #858585 for AA on surfaces.)

## Shape & spacing
- Radius: **2 px** max (status tags, inputs, buttons, cards). Only exception: **partner badges, 6 px** (`--radius-badge`, owner request 2026-12-07). No shadows.
- Hairline borders 1 px `--border`. Section dividers: full-width 1 px line.
- Spacing scale 4/8/12/16/24/32/48. Page side padding 16 px phone, 48 px desktop.

## Components
- **Header:** logo (left, ~28–32 px tall), app sections nav, year selector; right side small icon buttons: language (FI/EN), theme toggle (sun/moon), sign out. Phone: logo + year + menu; bottom nav stays.
- **Page head:** uppercase title + one mono subtitle line (e.g. year summary), primary action as ghost button on the right, divider line below.
- **Section label:** mono uppercase label above a group ("OPEN OFFERS STATISTICS"-style).
- **Stat tile / card:** `--surface`, 1 px border, mono label top, big Afacad number, optional secondary figure + mono caption; optional mini bar chart (bars `--surface-2`, current/selected bar `--accent`).
- **Buttons:** ghost by default — transparent, 1 px `--border-strong`, mono uppercase text, optional leading icon; primary = solid `--accent` with `--accent-contrast` text; danger = ghost with danger colours. Min height 36 px (44 px touch targets on phone).
- **Inputs/selects:** transparent / `--bg`, 1 px `--border-strong`, Afacad text, mono placeholder, focus ring 1 px `--accent`.
- **Tables:** `--surface`, header row `--surface-2` with mono uppercase labels + sort icons, hairline row borders, compact row height (36 px), numbers right-aligned tabular. Phone: compact rows (see "Compact density"), no cards.
- **Status tags:** mono uppercase, 1 px border, tinted background: Sold/Played = info, Done/Paid = ok, Overdue/Not fully staffed/contract-like warnings = warn, Cancelled/Deleted = danger or muted. Offer status: Open = info, Accepted = ok, Rejected = danger (owner request 2026-10-20). Gig status: Tuleva = info (blue), Soitettu = ok (green), Peruttu = danger (red). Invoicing (2026-10-31): row status Valmis laskutukseen = info (blue), Lähetetty = ok (light green: tinted green background, green border/text; owner 2026-10-31), Maksettu = full green box (solid filled `tag-ok-strong`). Gig invoicing tag (one label, next action): Maksettu = ok-strong (full green box), Laskutettavia rivejä = info (blue), Avoimia laskuja = warn (amber), Laskuttamatta = yellow (`tone-yellow`, only played gigs), – plain. (`tone-purple` exists but is unused.)
- **Partner badges (owner request 2026-12-07, TASK-205):** every partner name shown as a value is a `PartnerBadge` — the name in a box with a **6 px radius** (visibly rounder than the 2 px status tags), **pastel fill + dark text of the same hue** from the partner's colour, 1 px border one step darker, **body font (Afacad) in normal case** (not mono uppercase). **Compact, one fixed size (owner request 2026-12-07, TASK-209):** every badge is `--partner-badge-h` 22 px (tag height) × `--partner-badge-width` 4.5 rem (72 px; fits a first name of ~9–10 characters at 13 px), padding 2 px 4 px, text centred; it shows the **first name** only (first word; the full name when another partner in the reference list has the same first name), a longer one is cut with "…"; the full name is the `title` tooltip and the screen-reader text (visually hidden). Exception: the **people list and person page** (preview) use `partner-badge-full` — full name, auto width, may wrap. The colour is per-partner data (`Partner.color`: RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE, PINK, TEAL), set on the person page (8 swatches + "none"). Exception (owner decision 2026-12-07): one committed map of partner first names → colours (`frontend/src/components/partnerColors.ts`, the only place real names may appear) wins over the stored colour; the person page then shows "Väri on määritetty koodissa" under the swatches and the preview shows the fixed colour. Precedence: map → stored `color` → `null` = neutral pastel grey. Colours are the `--partner-<colour>-bg/-fg/-border` tokens, defined once per theme in `tokens.css` (text contrast ≥ 6.9:1 light, ≥ 8:1 dark; dark theme uses slightly deeper pastels). Where: table cells (seller, producer, offer seller, hours partner, import run, PO log actor, Tuottajat rows), people list names of partners / accountants (link inside the badge), read-only cost-line people who are partners, history actors and partner values in history change lines, "who / when" meta lines (invoice row status, PO paid / cancelled, Settings parameter changed). Not inside native `<select>`/`<option>`, text inputs or running sentences of notices / errors; filter popovers list plain names. An **inline partner select** (gig seller / producer, offer seller, task owner) is drawn as the chosen partner's compact badge (`partner-select`, `InlinePartnerSelect`): badge colours, radius, height (22 px) and font, a small chevron in the badge's text colour, **fixed width = badge width + `--partner-select-chevron` (16 px) = 88 px**, first name in the closed state (the options read the same short names; full name as the control's `title`), the box starts at the field's edge like a badge; options plain; accent focus ring as on every inline field — like the Laskutus status select drawn as its tag. Rows with these selects keep the normal row height. Badges and selects have `max-width: 100%` and truncate in a cell narrower than they are.
- **Dialogs:** `--surface`, 1 px border, title uppercase; phone = bottom sheet.
- **Icons:** thin line icons (e.g. `lucide-react`), 16 px, stroke 1.5.
- **Omat / For me page (was My gigs, 2026-11-08; renamed TASK-210, 2026-12-07):** first menu item "Omat / For me" (single-person `User` icon, distinct from the People group icon) at `/for-me` and partner start page (`/my-gigs`, `/year` redirect), replacing the Year page; page head "Omat" without a year selector or subtitle, document title "Omat – Instaglamour ERP"; three sections with section labels: **Omat keikat** (one data table: Päivä with weekday · Keikka link · Paikka · Roolit as muted tags · "Miehitys kesken" warn tag; phones: compact rows, gig name + tag on line 1, date · venue · roles on line 2), **Omat tehtävät** (the Tasks page rows, same look on every width, title as a link to Tehtävät instead of the inline field; "Ei avoimia tehtäviä" when empty), **Tarjoukset**.
- **Settings page (2026-11-06):** last menu item "Asetukset" (cog icon); page head + mono uppercase tabs (Kokoonpanot / Tietojen tuonti, hours-tab look); lineup list = data table (inactive rows muted, last); lineup editor = inline name + active switch + a lines table with the gig cost table's look and draft row (two-row lines on narrow widths).
- **Roles tab (2026-12-07, TASK-211):** Asetukset → "Roolit / Roles" (`/settings/roles`, second tab) = a data table of the musician roles in configured order: ↑ / ↓ icon buttons, inline FI and EN names (EN placeholder = FI name), usage counts "12 keikkariviä · 3 kokoonpanoa · 5 henkilöä" (meta), Aktiivinen switch, Poista (danger, confirm dialog) only when unused, else the muted hint "Käytössä – voit piilottaa"; inactive rows muted; add form (FI required, EN optional) under the table. Below a 720 px content width each role becomes a small block (FI / EN with mono column labels, ↑ / ↓ on the right, usage, then switch + Poista). Role names everywhere come from the reference data, not i18n.

## Logos
- Source: `frontend/assets/` (local, gitignored, 1080×1080 JPG). Committed versions: cropped to the logo (bbox ≈ x 50–1030, y 414–666) with **transparent background**, as optimized PNG (2× resolution for the header size) or SVG trace if clean.
- Dark theme → white logo; light theme → black logo. Header height ~28–32 px; sign-in page larger (~64–80 px).
- Also produce a favicon from the logo.

## Themes
- Dark and light. Default follows the OS (`prefers-color-scheme`); the header toggle overrides it and is remembered in `localStorage` (per browser). No flash of wrong theme on load.

## Inline editing (NFR-8)
- Existing items have **no Edit/Save buttons**: fields look like quiet values (no border, hover shows a hairline, focus shows the input style) and are editable directly.
- **Save on blur**; Enter also saves single-line fields (Ctrl/Cmd+Enter in textareas); **Esc** restores the last saved value. Unchanged values are not sent.
- Per-field state: *saving* (subtle spinner/mono "Saving…"), *saved* (brief ok check, ~1.5 s), *error* (danger border + translated field error under the field; the typed value stays; retry on next blur).
- Client-side validation runs before sending (same codes as the API); invalid values are not sent.
- Selects, checkboxes and switches save immediately on change.
- Money fields: euro input, sent as cents. Hours: 0.25 steps.
- One request per field change (PATCH with just that field; budget rows PUT the whole row).
- Keyboard and screen reader: real inputs with labels; state changes announced via a polite live region.
- Not inline: creating new items (form + Add), cancel/uncancel/delete (dialog with reason), gig dates (Move dialog), mark paid / unpay (action).

## Layout v2 — sidebar, smaller type, more space (owner request 2026-10-05)
Supersedes the header/nav and typography sizes above where they differ.

### Sidebar navigation
- Left sidebar on desktop/tablet (≥ 900 px): logo at top; nav items with **line icons** + label (Year, Gigs, People, Tasks, Hours, Budget); active item = `--surface-2` background + accent bar on the left; bottom area: language, theme toggle, sign out (with signed-in name as text when expanded).
- **Collapsible:** expanded ≈ 232 px (icon + label), collapsed ≈ 64 px (icons only, label as tooltip and accessible name). Toggle button in the sidebar; state persisted in `localStorage` (try/catch); smooth width transition (respects reduced motion).
- **Phone (< 900 px):** sidebar hidden; a top bar with ☰, logo and year selector; ☰ opens the sidebar as an overlay drawer from the left (backdrop, focus trap, Esc/backdrop/nav click closes). The bottom nav is removed.
- **Top bar of the content area:** page context left (optional breadcrumb/back), **year selector** right. Sticky.

### Typography (smaller)
| Token | Size |
|---|---|
| `--fs-title` | 22 px (phone 20) |
| `--fs-figure` | 20 px |
| `--fs-lg` | 16 px |
| `--fs-body` | 14 px |
| `--fs-small` | 12 px |
| `--fs-label` | 10 px (mono, letter-spacing 0.14em) |
| `--fs-meta` | 10 px |
Line-height body 1.5.

### Space & alignment
- 8 px grid. Section gap 40 px (phone 32), card padding 20 px (phone 16), gap between tiles/cards 16 px, page padding 40 px desktop / 16 px phone.
- One content container: max width 1200 px, left-aligned to the sidebar edge + page padding; every page uses the same container, so titles, tiles, tables and forms share one left edge.
- Grid: tiles in a 12-column grid (`StatGrid` spans), consistent heights per row; labels top-aligned; values baseline-aligned.
- Tables: numeric columns right-aligned with tabular figures; header and cell padding identical; first column aligned with the page edge of cards above.
- Forms/inline fields: labels in one column width per section; inputs aligned; consistent 36 px control height (44 px touch on phone).

### Layout v2.1 — controls in the top bar (owner request 2026-10-05)
- **Desktop (≥ 900 px):** language, theme toggle and sign out move from the sidebar to the **content top bar, right of the year selector**, as icon buttons (sign out tooltip/accessible description shows "Signed in as <name>"). Order: year selector · language · theme · sign out.
- **Sidebar bottom:** only the collapse/expand toggle remains, bottom-left; **no divider line** above it.
- **Phone (< 900 px):** top bar stays ☰ · logo · year (no room for three more icons); language, theme and sign out stay at the bottom of the drawer.

## Excel-style tables (owner request 2026-10-14, responsive 2026-10-15)
Used by the gig list (Keikat) and the offer list (Tarjoukset); same component, same look.
- **Offer list column order (TASK-212, 2026-12-08):** Tapahtuma, Luotu, Tapahtumapäivä, Paikka / kaupunki, Asiakas, Tila, Myyjä, Lähde, Tapahtumatyyppi, Lopputulos, Hinta, Linkitetty keikka, Toiminnot (same order in EN). Priorities, sorting, filters and phone rows unchanged (phone line 2 stays event date · client · created via CSS order).
- Header: column title + sort toggle (`aria-sort`) + **filter icon** for filterable columns. The icon is highlighted (accent) when the column is filtered.
- Filter popover (like Excel): search box (when > 8 values), "Valitse kaikki / Select all", "Tyhjennä / Clear", checkbox list of the column's distinct values in the current data (incl. "(tyhjä) / (blank)"), OK / Cancel. Keyboard accessible; Esc closes.
- Filters are client-side over the selected year's rows, combine with AND, and are kept in the URL; a "Tyhjennä suodattimet / Clear filters" button resets all. Search box above the table stays.
- **Responsive, no horizontal scroll (owner request 2026-10-15):** list pages with an Excel table (Keikat, Tarjoukset) use the **full content width** (no `--content-max`). The table is `width: 100%`; text cells wrap (dates, money, percentages and tags stay on one line). Columns have a priority; as the width shrinks, lower-priority columns are hidden instead of scrolling (see TASK-147 for the order). The table never scrolls sideways from 600 px up; below 600 px it is cards. Numeric columns right-aligned with tabular figures; identical paddings/row height to the offer list.
- Phone (< 600 px): cards; a "Suodattimet / Filters" button opens the same per-column filters in a sheet.
- Year figures/tiles above the table ignore filters (unchanged rules BR-082, BR-106).
- **Paging (TASK-193):** list tables (Ostotilaukset 50, Keikat / Tarjoukset / Asiakkaat / Henkilöt 100 rows) are paged client-side after filtering and sorting; a shared pager under the table ("‹ Edellinen · Sivu 2 / 5 · Seuraava ›" + "1–100 / 342", hidden on one page, wraps on phones) keeps the page in `?page=N` (omitted for 1), goes back to page 1 on any filter / search / sort change, and scrolls to the table top; totals and stat cards use the whole filtered set.

## Full-width, responsive tables everywhere (owner request 2026-10-15)
- **Every app page uses the full content width** (sidebar to window edge, page padding kept). The `--content-max` cap is removed from `.page-container` and the top bar; `.page-wide` becomes the default. The public offer page keeps its own `--doc-max`.
- Forms, notes and single-record field groups keep their own readable max widths (e.g. `--client-form-w`, label columns) — only the page container is uncapped.
- **Every table** (`DataTable`, hand-written `.data-table`, `ExcelTable`, cost list, hours tables, budget, year page) is `width: 100%` and fills its container; **no horizontal scrolling at ≥ 600 px**. Text cells wrap; numbers, dates, money, % and tags stay on one line. Where a table has too many columns, lower-priority columns hide on narrower widths (same mechanism as ExcelTable `priority`) or the table switches to its card/stacked layout.
- Numeric columns right-aligned with tabular figures, same paddings as the Excel tables.

## Compact density (owner request 2026-10-31)
- **More on screen, less air.** Reduce spacing tokens app-wide: page padding, section gaps, card padding, table cell padding and row height, form control height (desktop 32 px, touch targets stay ≥ 40 px on phones), heading margins. Keep everything aligned and readable; no overlapping or clipped text.
- **No cards on phones.** Lists that become cards below 600 px (ExcelTable, DataTable, people, clients, offers, purchase orders, hours, tasks, budget, cost lines) render as **compact rows**: one row per item, primary text + key figure on the first line, secondary info on a second line only when it doesn't fit. Tapping the row opens the item (or the row's link). Inline-editable lists keep their controls but in a compact row layout.
- **One line where possible:** short label/value pairs, tags, dates and money stay on one line; group related small fields side by side instead of stacked.
- **Phone gig rows (2026-10-31):** line 1 = gig name (truncates first) + gig status tag on the left, flexible gap, invoicing tag + price on the right (price last, prices line up). Line 2 = date, venue, client and margin % (no labels), staffing. Table column options: `phoneInline` (line 1 before the price), `phoneEnd` (line 1 after the price), `phoneMain`, `phoneBare`.
- **Phone offer rows (2026-11-02):** line 1 = offer name (truncates first) + status tag, flexible gap, price at the right edge. Line 2 = event date, client, created (no labels). Disposition select, convert button, row icons and place are not shown on phones (they are on the offer page).
- **Laskutus page (TASK-202, 2026-11-13):** menu item after Keikat (receipt-euro icon); read-only ExcelTable of every invoice row in API order (no sort / filters), 100 per page with the shared pager: Tila tag (gig-page tones), Luotu (priority 2), Asiakas, Keikka (date + lineup name, links to the gig), Kuvaus (+ "Automaattinen"), Summa, Laskutustiedot (3 lines, full text in the title + "Näytä kaikki" toggle when cut). Phone: line 1 = client + status tag; line 2 = gig date · description · amount; Laskutustiedot below (2 lines).
- **Keikat "Tuottajat" table (TASK-203, 2026-12-06):** in the year summary. **Desktop (TASK-213, 2026-12-08): from 1080 px content width** (container query on the summary, so the sidebar state counts — the same breakpoint as the gig page's two columns; e.g. 1280 px with the sidebar collapsed, 1440 / 1920 px either way) the six tiles sit on the left in a 3 × 2 grid with the cancelled line under them and the table on the right, both top-aligned; **the table column is 40 % of the summary width (TASK-214, 2026-12-08; `minmax(0, 1fr) minmax(0, 40%)`), the tiles take the remaining 60 % minus the gap** and stay 3 × 2; the table fills its column (`width: 100%`): the name column as wide as its content (one line), Q1–Q4 + Yhteensä right-aligned and equally wide, sharing the spare width (percentage columns: name 1 %, numbers 15 % each; only where "Yhteensä" needs more than an even share — FI at the narrowest desktop widths — is that column as wide as its header); the gig table follows full width below. Narrower (900 px and 1280 px with the sidebar expanded, tablet, phone): the table under the tiles and the cancelled line, full width. Hand-written `.data-table` without a visible caption (TASK-206; named by `aria-label`), rows = producers (API order, regular weight), Q1–Q4 + Yhteensä right-aligned tabular figures (zeros as 0), totals row = bold `tfoot`; stays a table on phones (no compact rows; number cells 8 px side padding below 600 px), fits 320 px without sideways scroll.
- **Seller / producer in list tables (TASK-206, 2026-12-07):** Keikat Myyjä / Tuottaja and Tarjoukset Myyjä cells are the inline partner select (`InlinePartnerSelect`, drawn as the picked partner's compact badge, fixed width since TASK-209, truncates instead of widening the column; options plain, active partners); saves one PATCH on change with the usual saving / saved / error states in the cell; deleted rows show the plain badge; BR-027 moved lines appear in a dismissable notice above the Keikat table; not shown on phone rows.
- **Whole-row click (TASK-207, 2026-12-07):** Keikat and Tarjoukset rows (table, phone rows and both deleted views) open the gig / offer on a click anywhere outside their links and controls (client link, gig link, selects, convert, icons, Restore keep their own action); Ctrl/Cmd or middle click opens a new tab, no navigation while text is selected; pointer cursor + the usual row hover; no extra tab stop (the name link stays the keyboard way in).
- **Hot days (TASK-217, 2026-12-08; gig rule TASK-219, 2026-12-09):** a 🔥 emoji right after the gig date in the Keikat table, phone rows and deleted view when ≥ 3 non-deleted sold gigs start on that date (cancelled / deleted gigs and offers do not count); tooltip and accessible name "Kuuma päivä: N keikkaa" (`role="img"`). In the table (≥ 600 px) the 🔥 is a zero-width inline box that sits in the cell's right padding, so the fit-content date column keeps its width. **The Tarjoukset list shows no 🔥** (the TASK-218 marker was removed). Forms: under the date input a warn tag "Kuuma päivä 🔥" + a muted count (polite live region, nothing while loading / on error / not hot) — new gig and convert dialog: the gig rule, "N keikkaa"; new offer: the offer rule (≥ 3 offers on the event date), "N tarjousta".
- **Manual hot-day marks (TASK-220, 2026-12-09):** right-click (desktop), long-press ~500 ms (touch; no text selection / link callout, the row's click is cancelled) or the Context-Menu key / Shift+F10 on a Keikat row link opens a small fixed-position menu (`role="menu"`, date as a muted title, 40 px items, kept on screen, focus on the first item, ↑ / ↓ / Home / End, Esc / Tab / outside press / real scroll close it) with "Merkitse kuumaksi 🔥" / "Merkitse ei-kuumaksi" / "Palauta automaattiseksi"; a marked 🔥 says "Kuuma päivä (merkitty)" and the gig form badge "Merkitty kuumaksi"; every effectively hot Keikat row (not the deleted view) gets a 3 px pastel orange inset bar on its left edge (`--hot-day-accent`, light + dark tokens; first cell in the table, the row on phones; no width change). Marks apply to gig hot days only; the new-offer form's "hot offer date" ignores them.
- **Special hot offer dates (TASK-221, 2026-12-09):** on the new-offer form only, juhannusperjantai / -lauantai (Fri 19–25.6. and the Saturday after) and itsenäisyyspäivän aatto (5.12. when 6.12. is Mon–Fri) always show a warn tag "Juhannusperjantai 🔥🥂" / "Juhannuslauantai 🔥🥂" / "Itsenäisyyspäivän aatto 🔥🇫🇮" (EN "Midsummer Friday 🔥🥂" …, "Independence Day Eve 🔥🇫🇮") instead of "Kuuma päivä 🔥", even below 3 offers; the emoji after the name are `aria-hidden` (the name is the text); with ≥ 3 offers the muted "· N tarjousta" follows. Pure calendar rule in `features/hotDays/specialOfferDays.ts`, no API.
- **Accountant role (TASK-204, 2026-12-06):** Laskutus "Tila" is the gig page's status select drawn as its tag (yellow / green, 40 px tall on phones, still line 1 of the phone row); an accountant gets a two-item menu (Laskutus, Ostotilaukset), gig / person names as plain text (same styles, no link; the PO fee table drops its "Avaa keikka" column), and the person page shows a "Rooli" select (Osakas / Kirjanpitäjä) under the email plus a radio pair in the grant dialog; the "Kirjanpitäjä" tag is a muted tag next to the info-toned "Osakas".
- **Task rows (2026-11-02):** one line per task (checkbox, title …, owner, due date, details + delete icons), 36 px from 600 px, 40 px on phones (owner hidden, due date as text). Description, owner/date fields on phones and the Myöhässä/Tehty tags show when the row is opened.
- **Tasks owner sort (TASK-210, 2026-12-07):** the Vastuuhenkilö column header (from 600 px) is a sort button like table headers (`th-sort`, up/down arrow icon, `aria-sort` on a one-row ARIA header table): A–Ö → Ö–A → default API order, by the name as shown, stable within one owner. Phones: a "Järjestys" select (Oletus · Vastuuhenkilö) in the filter bar after "Vain omat tehtävät". Remembered per browser (localStorage).
- **Gig page layout (2026-11-04):** from 1080 px content width two columns — left "Kulut ja miehitys" (~60 %, 2/3 from 1700 px), right the other sections in order; Muutoshistoria full width below. Narrower: one column, costs first, log last.
- **Gig cost list grouping (2026-11-05):** musician-role lines (musicians, Mix, DJ…) always first, then the other lines, API order kept within each group (no headings); musician rows on `--surface-musician` (`#212121` dark / `#f4f4f4` light; contrast raised 2026-11-09 from `#181818` / `#fbfbfb`), also on stacked phone rows; their hover uses `--surface-musician-hover` (`#2a2a2a` dark / `#e8e8e8` light) because `--surface-2` is too close to the row shade.
- **Omat (was My gigs) offers table tiers (TASK-208, 2026-12-07):** by section width from a 600 px viewport — under 920 px Tila hides and the date wraps; under 700 px Paikka hides too; event/client/venue cells may break inside words (`overflow-wrap: anywhere`).
