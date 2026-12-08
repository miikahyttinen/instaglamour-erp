import type { Page } from '@playwright/test';
import { createEventViaApi, eventTable, suffix } from './events';
import { api, expect, expectNoHorizontalScroll, fiDate, goNav, isMobile, signIn, tagOf, test } from './helpers';
import { createClientViaApi, createOfferViaApi, offerRow } from './offers';

// TASK-217 (api-contract "Hot days", owner request 2026-12-08): a date with ≥ 3 non-deleted offers
// is a hot day. Keikat list: 🔥 after the gig date (tooltip / name "Kuuma päivä: N tarjousta"),
// one GET /api/hot-days per year, refreshed after an offer change, the date column not wider.
// Forms: "Kuuma päivä 🔥" + "N tarjousta" next to the date. Tarjoukset (TASK-218): 🔥 after
// Tapahtumapäivä, one request per event-date year of the listed offers. Each project writes to its own year
// (M 2063, D 2064); names carry a random suffix.

const yearOf = (tag: string) => (tag === 'M' ? 2063 : 2064);

/** Offers on `date` right now (from the API), or 0 when it is not a hot day. */
async function offerCountOn(page: Page, date: string): Promise<number> {
  const days = (await api(page).get(`/hot-days?from=${date}&to=${date}`)) as { date: string; offerCount: number }[];
  return days.find((d) => d.date === date)?.offerCount ?? 0;
}

/** Records the `from..to` of every GET /api/hot-days the page sends. */
function trackHotDayRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (req.method() === 'GET' && url.pathname === '/api/hot-days') {
      seen.push(`${url.searchParams.get('from')}..${url.searchParams.get('to')}`);
    }
  });
  return seen;
}

test('Keikat: 🔥 after the date of a gig on a hot day; refreshed after a new offer; column not wider', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const hot = `${year}-07-10`;
  const cold = `${year}-07-11`;
  for (const i of [1, 2]) {
    await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} ${i}`, eventDate: hot, venue: 'Venue X' });
  }
  await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} cold`, eventDate: cold, venue: 'Venue X' });
  await createEventViaApi(page, { startDate: hot, venue: `Venue Hot ${s}` });
  await createEventViaApi(page, { startDate: cold, venue: `Venue Cold ${s}` });

  const requests = trackHotDayRequests(page);
  await page.goto('/gigs');
  const hotRow = eventTable(page).getByRole('row').filter({ hasText: `Venue Hot ${s}` });
  const coldRow = eventTable(page).getByRole('row').filter({ hasText: `Venue Cold ${s}` });
  await expect(hotRow).toBeVisible();
  await expect(coldRow).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests, 'one request for the selected year').toEqual([`${year}-01-01..${year}-12-31`]);
  // 2 offers on the date (fresh database): not hot yet.
  const before = await offerCountOn(page, hot);
  if (before === 0) await expect(hotRow.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);

  // The third offer through the New offer form, then back to Keikat in the app (no reload): the
  // list's hot days are refetched (offer change) and the 🔥 appears.
  await goNav(page, 'Tarjoukset');
  await page.getByRole('link', { name: 'Uusi tarjous' }).first().click();
  await page.getByLabel('Asiakas', { exact: true }).selectOption({ label: client.name });
  await page.getByLabel('Tapahtuma', { exact: true }).fill(`Offer ${s} 3`);
  await page.getByLabel('Tapahtumapäivä', { exact: true }).fill(hot);
  await page.getByLabel('Paikka', { exact: true }).fill('Venue X');
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/offers'));
  await page.getByRole('button', { name: 'Luo tarjous' }).click();
  expect((await created).status()).toBe(201);
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`Offer ${s} 3`) })).toBeVisible();

  const count = await offerCountOn(page, hot);
  expect(count).toBeGreaterThanOrEqual(3);
  await goNav(page, 'Keikat');
  const flame = hotRow.getByRole('img', { name: `Kuuma päivä: ${count} tarjousta` });
  await expect(flame).toBeVisible();
  await expect(flame).toHaveText('🔥');
  await expect(flame).toHaveAttribute('title', `Kuuma päivä: ${count} tarjousta`);
  // Right after the date, in the date cell.
  const dateCell = hotRow.locator('td.event-col-date');
  await expect(dateCell).toHaveText(`${fiDate(hot)}🔥`);
  // The suite runs on a fresh database (README); a rerun could have made the other date hot too.
  if ((await offerCountOn(page, cold)) === 0) {
    await expect(coldRow.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);
  }
  await expectNoHorizontalScroll(page, 'Keikat with a hot day');

  if (isMobile(testInfo)) return;

  // Desktop: the date column is as wide with the 🔥 as without it, and the 🔥 does not reach the
  // next cell's text (it sits in the paddings). No sideways scroll at 600–1920 px.
  const geometry = () =>
    dateCell.evaluate((td) => {
      const flameBox = td.querySelector('.hot-day-flame')?.getBoundingClientRect() ?? null;
      const next = td.nextElementSibling as HTMLElement;
      const nextText = next.getBoundingClientRect().left + parseFloat(getComputedStyle(next).paddingLeft);
      return { width: td.getBoundingClientRect().width, flameRight: flameBox?.right ?? null, nextText };
    });
  for (const width of [600, 900, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    // Let the resize settle (media-query re-render, container queries) before measuring.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: `${width} px: page width` })
      .toBeLessThanOrEqual(width);
    await expectNoHorizontalScroll(page, `Keikat with a hot day at ${width} px`);
    const withFlame = await geometry();
    expect(withFlame.flameRight, `${width} px: 🔥 shown`).not.toBeNull();
    expect(withFlame.flameRight!, `${width} px: 🔥 stays clear of the next cell's text`).toBeLessThanOrEqual(
      withFlame.nextText + 0.5,
    );
    await dateCell.evaluate((td) => td.querySelector('.hot-day-flame-slot')!.setAttribute('hidden', ''));
    const withoutFlame = await geometry();
    await dateCell.evaluate((td) => td.querySelector('.hot-day-flame-slot')!.removeAttribute('hidden'));
    expect(withFlame.width, `${width} px: the date column is not wider with the 🔥`).toBeCloseTo(withoutFlame.width, 0);
  }
});

test('Forms: "Kuuma päivä 🔥" next to the date on New offer and New gig for a hot date only', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const hot = `${year}-08-20`;
  const cold = `${year}-08-21`;
  for (const i of [1, 2, 3]) {
    await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} ${i}`, eventDate: hot, venue: 'Venue X' });
  }
  const count = await offerCountOn(page, hot);
  expect(count).toBeGreaterThanOrEqual(3);
  expect(await offerCountOn(page, cold)).toBe(0);

  const badge = page.getByText('Kuuma päivä 🔥', { exact: true });
  const offers = page.getByText(`${count} tarjousta`, { exact: true });

  for (const [path, label] of [
    ['/offers/new', 'Tapahtumapäivä'],
    ['/gigs/new', 'Alkupäivä'],
  ] as const) {
    await page.goto(path);
    const date = page.getByLabel(label, { exact: true });
    await expect(date).toBeVisible();
    await expect(badge, `${path}: nothing before a date`).toHaveCount(0);

    await date.fill(hot);
    await expect(badge, `${path}: hot date`).toBeVisible();
    await expect(offers).toBeVisible();
    // Next to the date: inside the date field's block.
    await expect(page.locator('.field').filter({ has: date }).filter({ has: badge })).toHaveCount(1);
    await expectNoHorizontalScroll(page, `${path} with the hot day badge`);

    await date.fill(cold);
    await expect(badge, `${path}: another date`).toHaveCount(0);
    await expect(offers).toHaveCount(0);
  }
});

test('Tarjoukset: 🔥 after Tapahtumapäivä on the offers of a hot date only; deleted view; column not wider', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const hot = `${year}-09-15`;
  const cold = `${year}-09-16`;
  const hotIds: string[] = [];
  for (const i of [1, 2, 3, 4]) {
    const offer = await createOfferViaApi(page, {
      clientId: client.id,
      eventName: `Offer ${s} ${i}`,
      eventDate: hot,
      venue: 'Venue X',
    });
    hotIds.push(offer.id);
  }
  await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} cold`, eventDate: cold, venue: 'Venue X' });
  // A deleted offer does not count (3 left → still hot) but is marked in the deleted view.
  await api(page).post(`/offers/${hotIds[3]}/delete`);
  const count = await offerCountOn(page, hot);
  expect(count).toBeGreaterThanOrEqual(3);

  const requests = trackHotDayRequests(page);
  await page.goto(`/offers?q=${encodeURIComponent(`Offer ${s}`)}`);
  const name = `Kuuma päivä: ${count} tarjousta`;
  for (const i of [1, 2, 3]) {
    const row = offerRow(page, `Offer ${s} ${i}`);
    const flame = row.getByRole('img', { name });
    await expect(flame, `offer ${i}`).toBeVisible();
    await expect(flame).toHaveText('🔥');
    await expect(flame).toHaveAttribute('title', name);
    // Right after the event date, in the Tapahtumapäivä cell.
    await expect(row.locator('td.offer-col-event-date')).toHaveText(`${fiDate(hot)}🔥`);
  }
  const coldRow = offerRow(page, `Offer ${s} cold`);
  await expect(coldRow).toBeVisible();
  // The suite runs on a fresh database (README); a rerun could have made the other date hot too.
  if ((await offerCountOn(page, cold)) === 0) {
    await expect(coldRow.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);
  }
  await page.waitForLoadState('networkidle');
  expect(requests, 'one request for the one event-date year listed').toEqual([`${year}-01-01..${year}-12-31`]);
  await expectNoHorizontalScroll(page, 'Tarjoukset with a hot day');

  if (!isMobile(testInfo)) {
    // The date column is as wide with the 🔥 as without it and the 🔥 stays clear of the next
    // visible cell's text; no sideways scroll at 600–1920 px.
    const dateCell = offerRow(page, `Offer ${s} 1`).locator('td.offer-col-event-date');
    const geometry = () =>
      dateCell.evaluate((td) => {
        const flameBox = td.querySelector('.hot-day-flame')?.getBoundingClientRect() ?? null;
        let next = td.nextElementSibling as HTMLElement | null;
        while (next && next.getBoundingClientRect().width === 0) next = next.nextElementSibling as HTMLElement | null;
        const nextText = next!.getBoundingClientRect().left + parseFloat(getComputedStyle(next!).paddingLeft);
        return { width: td.getBoundingClientRect().width, flameRight: flameBox?.right ?? null, nextText };
      });
    for (const width of [600, 900, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: `${width} px: page width` })
        .toBeLessThanOrEqual(width);
      await expectNoHorizontalScroll(page, `Tarjoukset with a hot day at ${width} px`);
      const withFlame = await geometry();
      expect(withFlame.flameRight, `${width} px: 🔥 shown`).not.toBeNull();
      expect(withFlame.flameRight!, `${width} px: 🔥 stays clear of the next cell's text`).toBeLessThanOrEqual(
        withFlame.nextText + 0.5,
      );
      await dateCell.evaluate((td) => td.querySelector('.hot-day-flame-slot')!.setAttribute('hidden', ''));
      const withoutFlame = await geometry();
      await dateCell.evaluate((td) => td.querySelector('.hot-day-flame-slot')!.removeAttribute('hidden'));
      expect(withFlame.width, `${width} px: the date column is not wider with the 🔥`).toBeCloseTo(withoutFlame.width, 0);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  }

  // Deleted view: the deleted offer on the hot date shows the 🔥 too.
  await page.getByRole('button', { name: 'Poistetut', exact: true }).click();
  const deletedRow = page
    .getByRole('table', { name: 'Poistetut', exact: true })
    .getByRole('row')
    .filter({ hasText: `Offer ${s} 4` });
  await expect(deletedRow.getByRole('img', { name })).toBeVisible();
  await expectNoHorizontalScroll(page, 'Tarjoukset deleted view with a hot day');
});
