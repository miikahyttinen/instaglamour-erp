import type { Locator } from '@playwright/test';
import { createEventViaApi, eventTable, suffix } from './events';
import { api, expect, isMobile, signIn, tagOf, test } from './helpers';
import { createClientViaApi, createOfferViaApi, offerRow } from './offers';

// TASK-207 (api-contract "Whole-row click in list tables"): a click on a Keikat / Tarjoukset row
// outside its links and controls opens the gig / offer (desktop table and phone rows); the client
// link keeps opening the client; Ctrl-click opens a new tab. Each project writes to its own year
// (M 2061, D 2062); names carry a random suffix, so reruns pass.

/** The cell of `row` that holds `text` exactly (a plain, non-interactive cell). */
const cellWith = (row: Locator, text: string) => row.getByRole('cell').filter({ hasText: new RegExp(`^${text}$`) });

/**
 * A real click / tap at the middle of `cell`. On phone rows the title link is stretched over the
 * whole row (CSS), so the tap lands on that overlay; Playwright's actionability check would call it
 * "intercepted", hence `force` (it still clicks at the cell's coordinates like a finger).
 */
const tap = (cell: Locator, options: Parameters<Locator['click']>[0] = {}) => cell.click({ force: true, ...options });

test('Keikat: a click on an empty cell opens the gig; the client link opens the client', async ({ page }, testInfo) => {
  const year = tagOf(testInfo) === 'M' ? 2061 : 2062;
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tagOf(testInfo)}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const event = await createEventViaApi(page, { startDate: `${year}-05-15`, venue: `Venue ${s}` });
  await api(page).patch(`/events/${event.id}`, { clientId: client.id });

  // Desktop: wide enough for the priority 2 Asiakas column.
  if (!isMobile(testInfo)) await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto('/gigs');
  const row = eventTable(page).getByRole('row').filter({ hasText: `Venue ${s}` });
  await expect(row).toBeVisible();
  await expect(row).toHaveCSS('cursor', 'pointer');

  // The venue cell (no link, no control) opens the gig.
  await tap(cellWith(row, `Venue ${s}`));
  await expect(page).toHaveURL(new RegExp(`/gigs/${event.id}$`));
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`Venue ${s}`) })).toBeVisible();

  // The client link in the same row opens the client, not the gig.
  await page.goBack();
  await expect(row).toBeVisible();
  await row.getByRole('link', { name: `Client ${s}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));

  if (isMobile(testInfo)) return;
  // Desktop: the seller select does not open the gig; Ctrl-click opens it in a new tab.
  await page.goto('/gigs');
  await row.getByRole('combobox', { name: /^Myyjä: / }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/gigs$/);
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    tap(cellWith(row, `Venue ${s}`), { modifiers: ['ControlOrMeta'] }),
  ]);
  await expect(tab).toHaveURL(new RegExp(`/gigs/${event.id}$`));
  await tab.close();
  await expect(page).toHaveURL(/\/gigs$/);
});

test('Keikat deleted view: a row click opens the read-only gig', async ({ page }, testInfo) => {
  const year = tagOf(testInfo) === 'M' ? 2061 : 2062;
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tagOf(testInfo)}${suffix()}`;
  const event = await createEventViaApi(page, { startDate: `${year}-06-15`, venue: `Venue ${s}` });
  await api(page).post(`/events/${event.id}/delete`, { reason: 'Synthetic reason' });

  await page.goto('/gigs?view=deleted');
  const row = page.getByRole('list', { name: 'Poistetut' }).getByRole('listitem').filter({ hasText: `Venue ${s}` });
  await expect(row).toBeVisible();
  await row.locator('.event-date').click();
  await expect(page).toHaveURL(new RegExp(`/gigs/${event.id}$`));
});

test('Tarjoukset: a click on an empty cell opens the offer; the client link opens the client', async ({ page }, testInfo) => {
  await signIn(page);
  const s = `${tagOf(testInfo)}${suffix()}`;
  const client = await createClientViaApi(page, `Client ${s}`);
  const offer = await createOfferViaApi(page, {
    clientId: client.id,
    eventName: `Offer ${s}`,
    eventDate: tagOf(testInfo) === 'M' ? '2061-03-01' : '2062-03-01',
    venue: `Venue ${s}`,
  });

  if (!isMobile(testInfo)) await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/offers?q=${encodeURIComponent(`Offer ${s}`)}`);
  const row = offerRow(page, `Offer ${s}`);
  await expect(row).toBeVisible();
  await expect(row).toHaveCSS('cursor', 'pointer');

  // The event date cell (shown on phones too) opens the offer.
  await tap(row.locator('td.offer-col-event-date'));
  await expect(page).toHaveURL(new RegExp(`/offers/${offer.id}$`));

  await page.goBack();
  await expect(row).toBeVisible();
  await row.getByRole('link', { name: `Client ${s}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client.id}$`));

  if (isMobile(testInfo)) return;
  // Desktop: the disposition select does not open the offer.
  await page.goto(`/offers?q=${encodeURIComponent(`Offer ${s}`)}`);
  await row.getByRole('combobox', { name: `Lopputulos: Offer ${s}`, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/offers\?/);
});
