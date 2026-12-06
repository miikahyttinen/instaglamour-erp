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
