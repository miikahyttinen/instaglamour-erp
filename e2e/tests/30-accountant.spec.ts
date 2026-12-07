import type { Page } from '@playwright/test';
import { createEventViaApi, suffix } from './events';
import {
  api,
  CURRENT_YEAR,
  expect,
  expectNoHorizontalScroll,
  isWide,
  NAV_NAME,
  openDrawer,
  pageHead,
  PARTNER_A,
  signIn,
  tagOf,
  test,
} from './helpers';
import { addLine, createPersonViaApi, poByNumber, poFutureYear, poRow } from './po';

// TASK-204 / TASK-064 (api-contract "Accountant role"): the seed's synthetic accountant
// ("Accountant A", accountant@example.com) sees only Laskutus and Ostotilaukset; every other app
// route redirects to /invoicing; it marks an invoice row sent on Laskutus and a PO paid. Setup is
// done as Partner A with tagged synthetic data in a far-future year per project.

const ACCOUNTANT = 'accountant@example.com';

/** Every 403 the page gets from the API (an accountant page must not call forbidden endpoints). */
function record403s(page: Page): string[] {
  const list: string[] = [];
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.pathname.startsWith('/api/') && res.status() === 403) list.push(`${res.request().method()} ${url.pathname}`);
  });
  return list;
}

async function navLinks(page: Page): Promise<string[]> {
  const scope = isWide(page) ? page : await openDrawer(page);
  return scope.getByRole('navigation', { name: NAV_NAME }).getByRole('link').allTextContents();
}

test('accountant: two menu items, partner routes redirect, invoice row sent on Laskutus, PO paid', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const tag = `${tagOf(testInfo)}${suffix()}`;

  // Setup as a partner: a gig with an invoice row and a person's fee on an open PO.
  await signIn(page, PARTNER_A, { selectedYear: CURRENT_YEAR });
  const person = await createPersonViaApi(page, `Accountant PO ${tag}`);
  const event = await createEventViaApi(page, { startDate: `${poFutureYear(testInfo)}-09-12`, venue: `Venue ACC ${tag}` });
  const lineId = await addLine(page, event.id, person.id, 'BASS', 25000);
  const po = (await api(page).post('/purchase-orders', { personId: person.id, costLineIds: [lineId] })) as { id: string; number: string };
  const description = `Accountant row ${tag}`;
  await api(page).post(`/events/${event.id}/invoice-rows`, { description, amountCents: 12300 });

  // Sign in as the accountant.
  const me = await signIn(page, ACCOUNTANT, { selectedYear: CURRENT_YEAR });
  const forbidden = record403s(page);

  // Start page = Laskutus; only Laskutus and Ostotilaukset in the menu.
  await page.goto('/');
  await expect(page).toHaveURL(/\/invoicing$/);
  await expect(pageHead(page).getByRole('heading', { name: 'Laskutus', level: 1 })).toBeVisible();
  expect(await navLinks(page)).toEqual(['Laskutus', 'Ostotilaukset']);
  if (!isWide(page)) await page.keyboard.press('Escape');

  // Every other app route → /invoicing.
  for (const path of ['/events', '/gigs', `/gigs/${event.id}`, '/for-me', '/my-gigs', `/people/${person.id}`, '/hours', '/settings']) {
    await page.goto(path);
    await expect(page, `${path} redirects`).toHaveURL(/\/invoicing$/);
    await expect(pageHead(page).getByRole('heading', { name: 'Laskutus', level: 1 })).toBeVisible();
  }

  // Laskutus: the gig is plain text; mark the row sent with the status select.
  const table = page.getByRole('table', { name: 'Laskurivit', exact: true });
  const row = table.locator('tbody tr').filter({ hasText: description });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('link')).toHaveCount(0);
  await expect(row.locator('td.inv-col-gig')).toContainText(event.lineupName);
  const status = row.locator('td.inv-col-status select');
  await expect(status).toHaveValue('NOT_SENT');
  await status.selectOption({ label: 'Lähetetty' });
  await expect
    .poll(async () => ((await api(page).get('/invoice-rows')) as { description: string; status: string }[]).find((r) => r.description === description)?.status)
    .toBe('SENT');
  await expectNoHorizontalScroll(page, 'Laskutus as accountant');

  // Ostotilaukset: one-click Mark paid; the PO page shows the person as plain text.
  await page.goto('/purchase-orders?q=' + encodeURIComponent(po.number));
  await expect(pageHead(page).getByRole('heading', { name: 'Ostotilaukset', level: 1 })).toBeVisible();
  await poRow(page, po.number).getByRole('button', { name: `Merkitse maksetuksi: ${po.number}` }).click();
  await expect.poll(async () => (await poByNumber(page, po.number)).status).toBe('PAID');
  const paid = (await api(page).get(`/purchase-orders/${po.id}`)) as { paidBy: string | null };
  expect(paid.paidBy).toBe(me.id);
  await expectNoHorizontalScroll(page, 'Ostotilaukset as accountant');

  await poRow(page, po.number).getByRole('link', { name: po.number, exact: true }).click();
  await expect(pageHead(page).getByRole('heading', { name: po.number, level: 1 })).toBeVisible();
  await expect(page.locator('.po-facts')).toContainText(person.name);
  await expect(page.locator('.po-facts').getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Ostotilauksen palkkiot' }).getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Historia' })).toContainText('Accountant A');
  await expectNoHorizontalScroll(page, 'PO page as accountant');

  expect(forbidden, 'no 403 responses on the accountant pages').toEqual([]);
});
