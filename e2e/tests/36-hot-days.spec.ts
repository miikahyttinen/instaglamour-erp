import type { Page } from '@playwright/test';
import { createEventViaApi, eventTable, suffix } from './events';
import { api, expect, expectNoHorizontalScroll, fiDate, goNav, isMobile, signIn, tagOf, test } from './helpers';
import { createClientViaApi, createOfferViaApi, offerRow, setDisposition } from './offers';

// TASK-219 (api-contract "Hot days count gigs, not offers", owner request 2026-12-09): a date on
// which ≥ 3 non-deleted SOLD gigs start is a hot day (cancelled / deleted gigs and offers do not
// count). Keikat list: 🔥 after the gig date (tooltip / name "Kuuma päivä: N keikkaa"), one
// GET /api/hot-days?kind=events per year, refreshed after a gig change, the date column not wider.
// Forms: New gig and the convert dialog use the gig rule ("N keikkaa"); New offer keeps the offer
// rule (kind=offers, "N tarjousta"). Tarjoukset shows no 🔥 at all. Each project writes to its own
// year (M 2063, D 2064); names carry a random suffix.

const yearOf = (tag: string) => (tag === 'M' ? 2063 : 2064);

/** The hot-day count on `date` right now (from the API), or 0 when it is not a hot day. */
async function countOn(page: Page, date: string, kind: 'events' | 'offers'): Promise<number> {
  const days = (await api(page).get(`/hot-days?from=${date}&to=${date}&kind=${kind}`)) as {
    date: string;
    eventCount?: number;
    offerCount?: number;
  }[];
  const day = days.find((d) => d.date === date);
  return (kind === 'events' ? day?.eventCount : day?.offerCount) ?? 0;
}

/** Records `kind:from..to` of every GET /api/hot-days the page sends. */
function trackHotDayRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (req.method() === 'GET' && url.pathname === '/api/hot-days') {
      const p = url.searchParams;
      seen.push(`${p.get('kind') ?? '-'}:${p.get('from')}..${p.get('to')}`);
    }
  });
  return seen;
}

test('Keikat: 🔥 when 3 sold gigs start on a date; cancelled gigs and offers do not count; refreshed after uncancel; column not wider', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const hot = `${year}-07-10`;
  const offersOnly = `${year}-07-11`;
  // 2 sold + 1 cancelled on `hot`; 3 offers there too (offers do not count).
  await createEventViaApi(page, { startDate: hot, venue: `Venue Hot ${s} 1` });
  await createEventViaApi(page, { startDate: hot, venue: `Venue Hot ${s} 2` });
  const cancelled = await createEventViaApi(page, { startDate: hot, venue: `Venue Hot ${s} 3` });
  await api(page).post(`/events/${cancelled.id}/cancel`, { reason: 'Synthetic cancel' });
  // 3 offers + 1 gig on another date: not hot.
  await createEventViaApi(page, { startDate: offersOnly, venue: `Venue Cold ${s}` });
  for (const i of [1, 2, 3]) {
    await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} ${i}`, eventDate: hot, venue: 'Venue X' });
    await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} o${i}`, eventDate: offersOnly, venue: 'Venue X' });
  }

  const requests = trackHotDayRequests(page);
  // Every status (F-008 marker): the default Tila filter hides cancelled gigs. After the uncancel
  // the plain Keikat link (default filter) is used; the gig is sold by then.
  await page.goto('/gigs?f.allStatuses=1');
  const hotRow = eventTable(page).getByRole('row').filter({ hasText: `Venue Hot ${s} 1` });
  const cancelledRow = eventTable(page).getByRole('row').filter({ hasText: `Venue Hot ${s} 3` });
  const coldRow = eventTable(page).getByRole('row').filter({ hasText: `Venue Cold ${s}` });
  await expect(hotRow).toBeVisible();
  await expect(cancelledRow).toBeVisible();
  await expect(coldRow).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests, 'one request for the selected year').toEqual([`events:${year}-01-01..${year}-12-31`]);
  // The suite runs on a fresh database (README); a rerun could have made the dates hot already.
  if ((await countOn(page, hot, 'events')) === 0) {
    await expect(hotRow.getByRole('img', { name: /^Kuuma päivä/ }), '2 sold + 1 cancelled').toHaveCount(0);
  }
  if ((await countOn(page, offersOnly, 'events')) === 0) {
    await expect(coldRow.getByRole('img', { name: /^Kuuma päivä/ }), '3 offers do not count').toHaveCount(0);
  }

  // Uncancel the third gig in the app (row click → gig page → Palauta myydyksi), then back to
  // Keikat without a reload: the list's hot days are refetched (gig change) and the 🔥 appears.
  // A real click / tap on the venue cell (phones: the row's stretched title link is on top, so
  // `force`, as in 33-row-click).
  await cancelledRow
    .getByRole('cell')
    .filter({ hasText: new RegExp(`^Venue Hot ${s} 3$`) })
    .click({ force: true });
  await expect(page).toHaveURL(new RegExp(`/gigs/${cancelled.id}$`));
  await page.getByRole('group', { name: 'Toiminnot' }).getByRole('button', { name: 'Palauta myydyksi' }).click();
  const uncancelDialog = page.getByRole('dialog', { name: 'Palauta keikka myydyksi' });
  await uncancelDialog.getByLabel('Syy').fill('Synthetic reason');
  await uncancelDialog.getByRole('button', { name: 'Palauta myydyksi' }).click();
  await expect(uncancelDialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Keikka palautettu myydyksi.' })).toBeVisible();

  const count = await countOn(page, hot, 'events');
  expect(count).toBeGreaterThanOrEqual(3);
  await goNav(page, 'Keikat');
  const flame = hotRow.getByRole('img', { name: `Kuuma päivä: ${count} keikkaa` });
  await expect(flame).toBeVisible();
  await expect(flame).toHaveText('🔥');
  await expect(flame).toHaveAttribute('title', `Kuuma päivä: ${count} keikkaa`);
  await expect(cancelledRow.getByRole('img', { name: `Kuuma päivä: ${count} keikkaa` })).toBeVisible();
  // Right after the date, in the date cell.
  const dateCell = hotRow.locator('td.event-col-date');
  await expect(dateCell).toHaveText(`${fiDate(hot)}🔥`);
  if ((await countOn(page, offersOnly, 'events')) === 0) {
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

test('Forms: New gig and convert dialog use the gig rule ("N keikkaa"); New offer keeps the offer rule ("N tarjousta")', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const gigsHot = `${year}-08-20`;
  const offersHot = `${year}-08-21`;
  const cold = `${year}-08-22`;
  for (const i of [1, 2, 3]) {
    await createEventViaApi(page, { startDate: gigsHot, venue: `Venue ${s} ${i}` });
    await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} ${i}`, eventDate: offersHot, venue: 'Venue X' });
  }
  const gigs = await countOn(page, gigsHot, 'events');
  const offers = await countOn(page, offersHot, 'offers');
  expect(gigs).toBeGreaterThanOrEqual(3);
  expect(offers).toBeGreaterThanOrEqual(3);
  // Fresh database: the gig date has no offers, the offer date no gigs, the cold date neither.
  const gigsHotOffers = await countOn(page, gigsHot, 'offers');
  const offersHotGigs = await countOn(page, offersHot, 'events');
  expect(await countOn(page, cold, 'events')).toBe(0);
  expect(await countOn(page, cold, 'offers')).toBe(0);

  const badge = page.getByText('Kuuma päivä 🔥', { exact: true });
  const requests = trackHotDayRequests(page);

  // New gig: the gig rule.
  await page.goto('/gigs/new');
  let date = page.getByLabel('Alkupäivä', { exact: true });
  await expect(date).toBeVisible();
  await expect(badge, 'new gig: nothing before a date').toHaveCount(0);
  await date.fill(gigsHot);
  await expect(badge, 'new gig: 3 sold gigs').toBeVisible();
  await expect(page.getByText(`${gigs} keikkaa`, { exact: true })).toBeVisible();
  // Next to the date: inside the date field's block.
  await expect(page.locator('.field').filter({ has: date }).filter({ has: badge })).toHaveCount(1);
  await expectNoHorizontalScroll(page, 'new gig with the hot day badge');
  expect(requests).toContain(`events:${gigsHot}..${gigsHot}`);
  if (offersHotGigs === 0) {
    await date.fill(offersHot);
    await expect(page.getByText(`${gigs} keikkaa`, { exact: true })).toHaveCount(0);
    await expect(badge, 'new gig: offers do not count').toHaveCount(0);
  }
  await date.fill(cold);
  await expect(badge, 'new gig: a cold date').toHaveCount(0);

  // New offer: the offer rule.
  await page.goto('/offers/new');
  date = page.getByLabel('Tapahtumapäivä', { exact: true });
  await expect(date).toBeVisible();
  await expect(badge, 'new offer: nothing before a date').toHaveCount(0);
  await date.fill(offersHot);
  await expect(badge, 'new offer: 3 offers').toBeVisible();
  await expect(page.getByText(`${offers} tarjousta`, { exact: true })).toBeVisible();
  await expect(page.locator('.field').filter({ has: date }).filter({ has: badge })).toHaveCount(1);
  await expectNoHorizontalScroll(page, 'new offer with the hot day badge');
  expect(requests).toContain(`offers:${offersHot}..${offersHot}`);
  if (gigsHotOffers === 0) {
    await date.fill(gigsHot);
    await expect(page.getByText(`${offers} tarjousta`, { exact: true })).toHaveCount(0);
    await expect(badge, 'new offer: gigs do not count').toHaveCount(0);
  }
  await date.fill(cold);
  await expect(badge, 'new offer: a cold date').toHaveCount(0);

  // Convert dialog: the gig rule for the prefilled start date (an accepted offer on the gig date).
  const ev = `Offer ${s} convert`;
  const offer = await createOfferViaApi(page, { clientId: client.id, eventName: ev, eventDate: gigsHot, venue: 'Venue X' });
  await setDisposition(page, offer.id, 'WON');
  await page.goto(`/offers/${offer.id}`);
  await page.getByRole('main').getByRole('button', { name: `Muuta keikaksi: ${ev}` }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Muuta keikaksi' });
  await expect(dialog.getByLabel('Alkupäivä', { exact: true })).toHaveValue(gigsHot);
  await expect(dialog.getByText('Kuuma päivä 🔥', { exact: true })).toBeVisible();
  await expect(dialog.getByText(`${gigs} keikkaa`, { exact: true })).toBeVisible();
  await dialog.getByLabel('Alkupäivä', { exact: true }).fill(cold);
  await expect(dialog.getByText('Kuuma päivä 🔥', { exact: true })).toHaveCount(0);
  await expectNoHorizontalScroll(page, 'convert dialog');
});

test('Tarjoukset: no 🔥 and no hot-days request, even on a date with 3 offers and 3 gigs; deleted view too', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const hot = `${year}-09-15`;
  const ids: string[] = [];
  for (const i of [1, 2, 3, 4]) {
    const offer = await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} ${i}`, eventDate: hot, venue: 'Venue X' });
    ids.push(offer.id);
  }
  for (const i of [1, 2, 3]) await createEventViaApi(page, { startDate: hot, venue: `Venue ${s} ${i}` });
  await api(page).post(`/offers/${ids[3]}/delete`);
  expect(await countOn(page, hot, 'events')).toBeGreaterThanOrEqual(3);
  expect(await countOn(page, hot, 'offers')).toBeGreaterThanOrEqual(3);

  const requests = trackHotDayRequests(page);
  await page.goto(`/offers?q=${encodeURIComponent(`Offer ${s}`)}`);
  for (const i of [1, 2, 3]) {
    const row = offerRow(page, `Offer ${s} ${i}`);
    await expect(row, `offer ${i}`).toBeVisible();
    await expect(row.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);
    await expect(row.locator('td.offer-col-event-date')).toHaveText(fiDate(hot));
  }
  await expect(page.getByText('🔥')).toHaveCount(0);
  await expectNoHorizontalScroll(page, 'Tarjoukset');

  await page.getByRole('button', { name: 'Poistetut', exact: true }).click();
  const deletedRow = page
    .getByRole('table', { name: 'Poistetut', exact: true })
    .getByRole('row')
    .filter({ hasText: `Offer ${s} 4` });
  await expect(deletedRow).toBeVisible();
  await expect(page.getByText('🔥')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(requests, 'Tarjoukset asks for no hot days').toEqual([]);
});
