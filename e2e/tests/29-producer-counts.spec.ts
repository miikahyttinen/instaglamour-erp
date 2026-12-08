import type { Locator, Page } from '@playwright/test';
import { createEventViaApi, suffix } from './events';
import { api, expect, expectNoHorizontalScroll, isMobile, signIn, tagOf, test } from './helpers';

// TASK-203 / TASK-062 (api-contract "Producer counts per quarter"): the Keikat year summary has a
// table "Tuottajat" (rows = producers, Q1…Q4, Yhteensä; totals row) = yearSummary.producerCounts.
// Counted: non-deleted SOLD events by start-date quarter. Each project writes to its own year
// (M 2053, D 2054); the expectations are deltas against the API before the spec's events, so a
// rerun on the same database still passes.

interface ProducerCounts {
  partners: { partnerId: string; quarters: number[]; total: number }[];
  quarterTotals: number[];
  grandTotal: number;
}

const table = (page: Page) => page.getByRole('table', { name: 'Tuottajat', exact: true });

async function apiCounts(page: Page, year: number): Promise<ProducerCounts> {
  const body = (await api(page).get(`/events?year=${year}`)) as { yearSummary: { producerCounts: ProducerCounts } };
  return body.yearSummary.producerCounts;
}

/** Cell texts of one row (row header + numbers). */
async function rowCells(row: Locator): Promise<string[]> {
  return (await row.locator('th, td').allTextContents()).map((t) => t.trim());
}

test('Keikat: "Tuottajat" table counts a new SOLD event of the producer in its quarter; totals row; fits the width', async ({ page }, testInfo) => {
  const year = tagOf(testInfo) === 'M' ? 2053 : 2054;
  const me = await signIn(page, undefined, { selectedYear: year });
  const before = await apiCounts(page, year);
  const mineBefore = before.partners.find((p) => p.partnerId === me.id)?.quarters ?? [0, 0, 0, 0];

  const s = `${tagOf(testInfo)}${suffix()}`;
  await createEventViaApi(page, { startDate: `${year}-05-15`, venue: `Venue ${s} Q2` });
  await createEventViaApi(page, { startDate: `${year}-11-30`, venue: `Venue ${s} Q4` });
  // Not counted: cancelled and deleted events.
  const cancelled = await createEventViaApi(page, { startDate: `${year}-02-01`, venue: `Venue ${s} cancelled` });
  await api(page).post(`/events/${cancelled.id}/cancel`, { reason: 'Synthetic cancel' });
  const deleted = await createEventViaApi(page, { startDate: `${year}-08-01`, venue: `Venue ${s} deleted` });
  await api(page).post(`/events/${deleted.id}/delete`, { reason: 'Synthetic delete' });

  const after = await apiCounts(page, year);
  const mine = after.partners.find((p) => p.partnerId === me.id);
  expect(mine?.quarters, 'API: Q2 and Q4 +1, cancelled / deleted not counted').toEqual([
    mineBefore[0],
    mineBefore[1]! + 1,
    mineBefore[2],
    mineBefore[3]! + 1,
  ]);

  await page.goto('/gigs');
  await expect(page.getByRole('heading', { level: 1, name: `Keikat ${year}` })).toBeVisible();
  const summary = page.getByRole('region', { name: 'Vuosi yhteensä' });
  await expect(summary.getByRole('table', { name: 'Tuottajat', exact: true })).toBeVisible();

  const headers = (await table(page).locator('thead th').allTextContents()).map((t) => t.trim().toUpperCase());
  expect(headers).toEqual(['TUOTTAJA', 'Q1', 'Q2', 'Q3', 'Q4', 'YHTEENSÄ']);

  // Body rows = API rows (order and figures), names from the reference partners.
  const ref = (await api(page).get('/reference')) as { partners: { id: string; name: string }[] };
  const nameOf = (id: string) => ref.partners.find((p) => p.id === id)?.name ?? '–';
  const bodyRows = table(page).locator('tbody tr');
  await expect(bodyRows).toHaveCount(after.partners.length);
  for (const [i, p] of after.partners.entries()) {
    expect(await rowCells(bodyRows.nth(i))).toEqual([nameOf(p.partnerId), ...p.quarters.map(String), String(p.total)]);
  }
  const myRow = bodyRows.filter({ has: page.getByRole('rowheader', { name: me.name, exact: true }) });
  expect(await rowCells(myRow)).toEqual([me.name, ...mine!.quarters.map(String), String(mine!.total)]);

  // Totals row (bold footer) = quarterTotals + grandTotal = the "Keikkoja" tile.
  const totals = table(page).locator('tfoot tr');
  expect(await rowCells(totals)).toEqual(['Yhteensä', ...after.quarterTotals.map(String), String(after.grandTotal)]);
  expect(Number(await totals.locator('td').first().evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);
  await expect(summary.getByText('Keikkoja', { exact: true }).locator('xpath=following-sibling::*[1]')).toHaveText(
    String(after.grandTotal),
  );

  // Numbers right-aligned.
  expect(await totals.locator('td').last().evaluate((el) => getComputedStyle(el).textAlign)).toBe('right');

  // No sideways scroll: page and table (375 px phone; 600–1920 px on desktop).
  const tableFits = async (where: string) => {
    const wrap = table(page).locator('xpath=..');
    const m = await wrap.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(m.scroll, `${where}: table scrolls sideways`).toBeLessThanOrEqual(m.client);
    await expectNoHorizontalScroll(page, where);
  };
  if (isMobile(testInfo)) {
    await tableFits('Keikat 375 px');
  } else {
    for (const width of [600, 900, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await tableFits(`Keikat ${width} px`);
    }
  }

  // English.
  await signIn(page, undefined, { selectedYear: year, language: 'en' });
  await page.goto('/gigs');
  const en = page.getByRole('table', { name: 'Producer counts', exact: true });
  await expect(en).toBeVisible();
  await expect(en.locator('tfoot th')).toHaveText('Total');
});

// TASK-213 / TASK-214: from a 1080 px wide summary (content width, so the sidebar state counts; same
// breakpoint as the gig page columns) the six tiles (3 × 2, cancelled line below) are on the left and
// "Tuottajat" on the right, top-aligned, the table 40 % of the summary width and filling it (name
// column first, the five number columns equally wide, right-aligned); the gig table full width
// below. Narrower: tiles, then the table under them. Read-only.
test('Keikat: tiles and "Tuottajat" side by side on a wide page, stacked otherwise; gig table below', async ({ page }, testInfo) => {
  const SIDEBAR_KEY = 'ig-sidebar'; // frontend/src/layout/sidebarState.ts
  const summary = page.getByRole('region', { name: /^(Vuosi yhteensä|Year total)$/ });
  const tiles = summary.locator('.event-stat-grid .stat-tile');
  const box = async (l: Locator) => (await l.boundingBox())!;

  const check = async (where: string, sideBySide: boolean) => {
    await page.goto('/gigs');
    await expect(summary.getByRole('table')).toBeVisible();
    await expect(tiles).toHaveCount(6);
    const grid = await box(summary.locator('.event-stat-grid'));
    const table = await box(summary.locator('.event-producer-counts'));
    const tileBoxes = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => box(tiles.nth(i))));
    const tileRows = new Set(tileBoxes.map((b) => Math.round(b.y))).size;
    const whole = await box(summary);
    if (sideBySide) {
      expect(tileRows, `${where}: tiles 3 × 2`).toBe(2);
      expect(table.x, `${where}: table right of the tiles`).toBeGreaterThanOrEqual(grid.x + grid.width);
      expect(Math.abs(table.y - grid.y), `${where}: both columns top-aligned`).toBeLessThanOrEqual(1);
      expect(Math.abs(table.width - whole.width * 0.4), `${where}: table 40 % of the summary`).toBeLessThanOrEqual(3);
      expect(table.x + table.width, `${where}: table at the right edge`).toBeGreaterThan(whole.x + whole.width - 2);
      const inner = await box(summary.getByRole('table'));
      expect(inner.width, `${where}: table fills its column (wrap border aside)`).toBeGreaterThanOrEqual(table.width - 3);
      const head = summary.getByRole('table').locator('thead th');
      await expect(head).toHaveCount(6);
      const cols = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => box(head.nth(i))));
      expect(cols[0].x, `${where}: name column first`).toBeLessThan(cols[1].x);
      const nums = cols.slice(1).map((c) => c.width);
      const quarters = nums.slice(0, 4);
      expect(Math.max(...quarters) - Math.min(...quarters), `${where}: Q1–Q4 equally wide`).toBeLessThanOrEqual(1);
      // "Yhteensä" / "Total" is as wide as the others, or wider only where its header needs more
      // than an even share (FI at the narrowest desktop widths).
      const totalHead = await head.nth(5).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const s = getComputedStyle(el);
        return r.getBoundingClientRect().width + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
      });
      expect(nums[4], `${where}: total column even, or just its header`).toBeLessThanOrEqual(
        Math.max(quarters[0], totalHead) + 2,
      );
      expect(nums[4], `${where}: total column not narrower`).toBeGreaterThanOrEqual(quarters[0] - 1);
      // The name column is as wide as its widest cell (badge / "Tuottaja" / "Yhteensä"): no spare width.
      const nameContent = await summary.getByRole('table').evaluate((t) =>
        Math.max(
          ...[...t.querySelectorAll<HTMLElement>('tr > :first-child')].map((el) => {
            const r = document.createRange();
            r.selectNodeContents(el);
            const s = getComputedStyle(el);
            return r.getBoundingClientRect().width + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
          }),
        ),
      );
      expect(cols[0].width, `${where}: name column sized to its content`).toBeLessThanOrEqual(nameContent + 3);
      const align = await head.nth(5).evaluate((el) => getComputedStyle(el).textAlign);
      expect(align, `${where}: number columns right-aligned`).toBe('right');
    } else {
      expect(table.y, `${where}: table under the tiles`).toBeGreaterThanOrEqual(grid.y + grid.height);
      expect(Math.abs(table.x - grid.x), `${where}: one column`).toBeLessThanOrEqual(1);
      expect(table.width, `${where}: table full width`).toBeGreaterThan(whole.width - 2);
    }
    const gigs = await box(page.getByRole('table', { name: /^(Keikkalista|Gig list)$/ }));
    expect(gigs.y, `${where}: gig table below the summary`).toBeGreaterThanOrEqual(
      Math.max(grid.y + grid.height, table.y + table.height),
    );
    await expectNoHorizontalScroll(page, `Keikat summary, ${where}`);
  };

  if (isMobile(testInfo)) {
    await signIn(page);
    await check('375 px', false);
    return;
  }
  for (const [mode, w, sideBySide, language] of [
    ['expanded', 900, false, 'fi'],
    ['expanded', 1280, false, 'fi'], // content ≈ 1000 px: below the breakpoint, as on the gig page
    ['collapsed', 1280, true, 'fi'],
    ['expanded', 1440, true, 'fi'],
    ['collapsed', 1440, true, 'en'],
    ['expanded', 1920, true, 'en'],
    ['collapsed', 1920, true, 'fi'],
  ] as const) {
    await signIn(page, undefined, { language });
    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [SIDEBAR_KEY, mode]);
    await page.setViewportSize({ width: w, height: 900 });
    await check(`sidebar ${mode}, ${w} px, ${language}`, sideBySide);
  }
});
