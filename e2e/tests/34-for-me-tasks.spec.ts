import type { Locator, Page } from '@playwright/test';
import { api, expect, expectNoHorizontalScroll, goNav, isMobile, signIn, tagOf, test } from './helpers';
import { suffix } from './events';

// TASK-210: "Omat keikat / My gigs" is now "Omat / For me" (/for-me, single-person menu icon) with a
// new section "Omat tehtävät / My tasks" between the gigs and the offers: my open tasks in the API
// order, drawn with the Tasks page row (mark done, overdue, details), the title linking to the
// Tasks page, one cache with the Tasks page. Synthetic data only.

interface ApiTask {
  id: string;
  title: string;
  completedAt: string | null;
}

const NAV_NAME = 'Päävalikko';

/** `YYYY-MM-DD`, `days` from today (Helsinki is close enough for a two-day margin). */
function isoDay(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

const section = (page: Page): Locator => page.getByRole('region', { name: 'Omat tehtävät' });
const sectionTitles = (page: Page) =>
  section(page)
    .getByTestId('task-item')
    .evaluateAll((items) => items.map((li) => li.querySelector('.task-title a')?.textContent ?? ''));
const rowOf = (page: Page, title: string): Locator =>
  section(page).getByTestId('task-item').filter({ has: page.getByRole('link', { name: title, exact: true }) });

test('Omat: my open tasks between my gigs and my offers, shared with the Tasks page', async ({ page }, testInfo) => {
  const me = await signIn(page);
  const s = `${tagOf(testInfo)}-${suffix()}`;
  const partners = ((await api(page).get('/reference')) as { partners: { id: string; name: string }[] }).partners;
  const partnerB = partners.find((p) => p.name === 'Partner B')!.id;
  const long = `Synthetic for-me ${s} overdue task with a long synthetic title that does not fit on one line`;
  const open = `Synthetic for-me ${s} open`;
  const other = `Synthetic for-me ${s} other owner`;
  const done = `Synthetic for-me ${s} done`;
  await api(page).post('/tasks', { title: long, ownerId: me.id, dueDate: isoDay(-2), description: 'Synthetic details' });
  await api(page).post('/tasks', { title: open, ownerId: me.id, dueDate: null });
  await api(page).post('/tasks', { title: other, ownerId: partnerB, dueDate: null });
  const doneTask = (await api(page).post('/tasks', { title: done, ownerId: me.id })) as ApiTask;
  await api(page).patch(`/tasks/${doneTask.id}`, { status: 'DONE' });

  // The start page is Omat at /for-me; the old URL still lands there.
  await page.goto('/my-gigs');
  await expect(page).toHaveURL(/\/for-me$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Omat' })).toBeVisible();
  await expect(page).toHaveTitle('Omat – Instaglamour ERP');
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
    'Omat keikat',
    'Omat tehtävät',
    'Tarjoukset',
  ]);

  // Same rows in the same order as GET /api/tasks?status=OPEN&ownerId=<me>.
  const listed = (await api(page).get(`/tasks?status=OPEN&ownerId=${me.id}`)) as ApiTask[];
  await expect.poll(() => sectionTitles(page)).toEqual(listed.map((t) => t.title));
  const titles = await sectionTitles(page);
  expect(titles).toContain(long);
  expect(titles).toContain(open);
  expect(titles).not.toContain(other);
  expect(titles).not.toContain(done);

  // The Tasks page row: one line, overdue rule, details; the title links to the Tasks page.
  const overdue = rowOf(page, long);
  await expect(overdue).toHaveClass(/task-overdue/);
  await expect(overdue.getByRole('link', { name: long, exact: true })).toHaveAttribute('href', '/tasks');
  await expect(overdue.getByLabel('Otsikko', { exact: true })).toHaveCount(0);
  const max = (page.viewportSize()?.width ?? 0) >= 600 ? 36 : 40;
  expect((await overdue.boundingBox())?.height, `task row height (≤ ${max} px)`).toBeLessThanOrEqual(max + 0.5);
  await overdue.getByRole('button', { name: `Näytä tiedot: ${long}`, exact: true }).click();
  await expect(overdue.getByLabel('Kuvaus', { exact: true })).toHaveValue('Synthetic details');
  await expect(overdue.locator('.task-tags')).toContainText('Myöhässä');
  await overdue.getByRole('button', { name: `Piilota tiedot: ${long}`, exact: true }).click();

  // No sideways scroll: 375 (phone project) and 600–1920 (desktop project).
  if (isMobile(testInfo)) {
    await expectNoHorizontalScroll(page, 'Omat with tasks, 375 px');
  } else {
    // A single-person menu icon, distinct from the People group icon.
    const nav = page.getByRole('navigation', { name: NAV_NAME });
    await expect(nav.getByRole('link', { name: 'Omat', exact: true }).locator('svg')).toHaveClass(/lucide-user\b/);
    await expect(nav.getByRole('link', { name: 'Henkilöt', exact: true }).locator('svg')).toHaveClass(/lucide-users\b/);
    for (const w of [600, 900, 1200, 1440, 1920]) {
      await page.setViewportSize({ width: w, height: 800 });
      await expectNoHorizontalScroll(page, `Omat with tasks, ${w} px`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  }

  // Mark done with one tap: the row leaves, the API has it done.
  await rowOf(page, open).getByRole('button', { name: `Merkitse tehdyksi: ${open}`, exact: true }).click();
  await expect(rowOf(page, open)).toHaveCount(0);
  const all = (await api(page).get('/tasks?status=ALL')) as ApiTask[];
  expect(all.find((t) => t.title === open)?.completedAt).not.toBeNull();

  // The title link opens the Tasks page; the task done on Omat is not in its open list.
  await overdue.getByRole('link', { name: long, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tehtävät' })).toBeVisible();
  const tasksRow = (title: string) =>
    page.getByTestId('task-item').filter({ has: page.getByRole('button', { name: `Poista: ${title}`, exact: true }) });
  await expect(tasksRow(long)).toBeVisible();
  await expect(tasksRow(open)).toHaveCount(0);

  // Done on the Tasks page → gone from Omat.
  await tasksRow(long).getByRole('button', { name: `Merkitse tehdyksi: ${long}`, exact: true }).click();
  await expect(tasksRow(long)).toHaveCount(0);
  await goNav(page, 'Omat');
  await expect(page.getByRole('heading', { level: 1, name: 'Omat' })).toBeVisible();
  await expect(section(page)).toBeVisible();
  await expect.poll(() => sectionTitles(page)).not.toContain(long);
  const left = (await api(page).get(`/tasks?status=OPEN&ownerId=${me.id}`)) as ApiTask[];
  if (left.length === 0) await expect(section(page).getByText('Ei avoimia tehtäviä')).toBeVisible();
  else await expect.poll(() => sectionTitles(page)).toEqual(left.map((t) => t.title));
});
