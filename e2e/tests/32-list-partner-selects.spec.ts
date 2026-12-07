import type { Locator, Page } from '@playwright/test';
import { createEventViaApi, eventTable, suffix } from './events';
import { api, expect, expectNoHorizontalScroll, isMobile, signIn, tagOf, test } from './helpers';
import { createClientViaApi, createOfferViaApi, offerRow } from './offers';

// TASK-206 (api-contract "Seller / producer editable in list tables"): on the Keikat list the
// Myyjä / Tuottaja cells and on the Tarjoukset list the Myyjä cell are inline partner selects
// (badge look, active partners) saving one PATCH; the producer counts table has no visible
// caption. Phone rows do not show these columns. Each project writes to its own year (M 2059,
// D 2060); expectations are deltas against the API, so reruns pass.

interface ProducerCounts {
  partners: { partnerId: string; quarters: number[]; total: number }[];
}
interface RefPartner {
  id: string;
  name: string;
  active: boolean;
  role: string;
}

async function apiCounts(page: Page, year: number): Promise<ProducerCounts> {
  const body = (await api(page).get(`/events?year=${year}`)) as { yearSummary: { producerCounts: ProducerCounts } };
  return body.yearSummary.producerCounts;
}

const totalOf = (counts: ProducerCounts, id: string) => counts.partners.find((p) => p.partnerId === id)?.total ?? 0;

/** Another active PARTNER-role user than `meId` (synthetic seed partner). */
async function otherPartner(page: Page, meId: string): Promise<RefPartner> {
  const ref = (await api(page).get('/reference')) as { partners: RefPartner[] };
  const other = ref.partners.find((p) => p.id !== meId && p.active && p.role !== 'ACCOUNTANT');
  if (!other) throw new Error('No second active partner in the example seed');
  return other;
}

const producerTable = (page: Page) => page.getByRole('table', { name: 'Tuottajat', exact: true });
const producerTotal = (page: Page, name: string) =>
  producerTable(page).getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).locator('td').last();

/** The select in a table cell is never wider than its cell. */
async function expectSelectInsideCell(select: Locator, where: string) {
  const m = await select.evaluate((el) => ({
    select: el.getBoundingClientRect().right,
    cell: el.closest('td')!.getBoundingClientRect().right,
  }));
  expect(m.select, `${where}: select sticks out of its cell`).toBeLessThanOrEqual(m.cell + 0.5);
}

test('Keikat: change the producer in the list → one PATCH, Tuottajat row updates; no caption; fits 600–1920', async ({ page }, testInfo) => {
  const year = tagOf(testInfo) === 'M' ? 2059 : 2060;
  const me = await signIn(page, undefined, { selectedYear: year });
  const other = await otherPartner(page, me.id);
  const s = `${tagOf(testInfo)}${suffix()}`;
  const event = await createEventViaApi(page, { startDate: `${year}-05-15`, venue: `Venue ${s}` });
  const before = await apiCounts(page, year);

  await page.goto('/gigs');
  await expect(page.getByRole('heading', { level: 1, name: `Keikat ${year}` })).toBeVisible();
  // Producer counts: no visible caption, the table keeps its name and header row.
  await expect(producerTable(page)).toBeVisible();
  await expect(producerTable(page).locator('caption')).toHaveCount(0);
  await expect(producerTable(page).locator('thead th')).toHaveText(['Tuottaja', 'Q1', 'Q2', 'Q3', 'Q4', 'Yhteensä'], {
    ignoreCase: true,
  });

  const row = eventTable(page).getByRole('row').filter({ hasText: `Venue ${s}` });
  if (isMobile(testInfo)) {
    // Phone rows unchanged: the seller / producer columns are not shown.
    await expect(row.getByRole('combobox')).toHaveCount(0);
    await expectNoHorizontalScroll(page, 'Keikat 375 px');
    return;
  }

  // Every column (incl. priority 3 Tuottaja) is shown on a wide table.
  await page.setViewportSize({ width: 1920, height: 900 });
  const producer = row.getByRole('combobox', { name: /^Tuottaja: / });
  await expect(producer).toBeVisible();
  await expect(producer.locator('option:checked')).toHaveText(me.name);
  await expect(producer.locator('xpath=ancestor::*[contains(@class,"inline-field")][1]')).toHaveClass(/partner-select/);

  const patch = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith(`/api/events/${event.id}`));
  await producer.selectOption({ label: other.name });
  expect((await patch).postDataJSON()).toEqual({ producerId: other.id });
  await expect(producer.locator('xpath=ancestor::*[contains(@class,"inline-field")][1]')).toHaveClass(/is-saved/);
  await expect(page).toHaveURL(/\/gigs$/);

  // Producer counts follow (API and the table).
  const after = await apiCounts(page, year);
  expect(totalOf(after, other.id)).toBe(totalOf(before, other.id) + 1);
  expect(totalOf(after, me.id)).toBe(totalOf(before, me.id) - 1);
  await expect(producerTotal(page, other.name)).toHaveText(String(totalOf(after, other.id)));
  await expect(producerTotal(page, me.name)).toHaveText(String(totalOf(after, me.id)));

  // Saved: a reload shows the new producer.
  await page.reload();
  await expect(row.getByRole('combobox', { name: /^Tuottaja: / }).locator('option:checked')).toHaveText(other.name);

  // TASK-209 (api-contract "Compact partner badges and selects"): the selects are compact — badge
  // height, the same fixed width (badge width + chevron), full name as tooltip — and the row is
  // back to the normal row height.
  await page.setViewportSize({ width: 1920, height: 900 });
  const sizes = await row.getByRole('combobox').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const badge = document.querySelector('.event-producer-counts .partner-badge')!.getBoundingClientRect();
      const field = el.closest('.inline-field')!.getBoundingClientRect();
      return { w: r.width, h: r.height, badgeW: badge.width, title: el.getAttribute('title'), fieldH: field.height };
    }),
  );
  expect(sizes).toHaveLength(2);
  for (const size of sizes) {
    expect(size.h, 'select height').toBeGreaterThanOrEqual(22);
    expect(size.h, 'select height').toBeLessThanOrEqual(24);
    expect(size.w, 'select width = the other select').toBeCloseTo(sizes[0]!.w, 0);
    expect(size.w - size.badgeW, 'select width = badge width + a small chevron').toBeGreaterThan(8);
    expect(size.w - size.badgeW, 'select width = badge width + a small chevron').toBeLessThanOrEqual(24);
    // The field is no taller than the select: the select no longer sets the row height.
    expect(size.fieldH, 'select field height').toBeLessThanOrEqual(24);
  }
  expect(sizes.map((s) => s.title)).toEqual([me.name, other.name]);

  for (const width of [600, 900, 1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalScroll(page, `Keikat ${width} px`);
    for (const select of await row.getByRole('combobox').all()) {
      if (await select.isVisible()) await expectSelectInsideCell(select, `Keikat ${width} px`);
    }
  }
});

test('Tarjoukset: change the offer seller in the list → one offer PATCH', async ({ page }, testInfo) => {
  const me = await signIn(page);
  const other = await otherPartner(page, me.id);
  const s = `${tagOf(testInfo)}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const offer = await createOfferViaApi(page, {
    clientId: client.id,
    eventName: `Offer ${s}`,
    eventDate: '2059-03-01',
    venue: `Venue ${s}`,
    sellerId: me.id,
  });

  await page.goto(`/offers?q=${encodeURIComponent(`Offer ${s}`)}`);
  const row = offerRow(page, `Offer ${s}`);
  await expect(row).toBeVisible();
  if (isMobile(testInfo)) {
    await expect(row.getByRole('combobox')).toHaveCount(0);
    await expectNoHorizontalScroll(page, 'Tarjoukset 375 px');
    return;
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const seller = row.getByRole('combobox', { name: `Myyjä: Offer ${s}`, exact: true });
  await expect(seller.locator('option:checked')).toHaveText(me.name);
  const patch = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith(`/api/offers/${offer.id}`));
  await seller.selectOption({ label: other.name });
  expect((await patch).postDataJSON()).toEqual({ sellerId: other.id });
  await expect(seller.locator('xpath=ancestor::*[contains(@class,"inline-field")][1]')).toHaveClass(/is-saved/);
  await expect(page).toHaveURL(/\/offers/);
  const saved = (await api(page).get(`/offers/${offer.id}`)) as { sellerId: string };
  expect(saved.sellerId).toBe(other.id);

  for (const width of [600, 1100, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalScroll(page, `Tarjoukset ${width} px`);
    if (await seller.isVisible()) await expectSelectInsideCell(seller, `Tarjoukset ${width} px`);
  }
});
