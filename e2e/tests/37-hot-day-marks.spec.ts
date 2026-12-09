import type { Locator, Page } from '@playwright/test';
import { createEventViaApi, eventTable, suffix } from './events';
import { api, expect, expectNoHorizontalScroll, isMobile, signIn, tagOf, test } from './helpers';

// TASK-220 (api-contract "Manual hot-day marks", owner request 2026-12-09): right-click (desktop)
// or long-press (phones) on a Keikat row opens a menu for the gig's start date: "Merkitse kuumaksi
// 🔥" (not hot), "Merkitse ei-kuumaksi" (hot), "Palauta automaattiseksi" (marked). A mark overrides
// the automatic rule (≥ 3 sold gigs); the 🔥 says "Kuuma päivä (merkitty)" for a mark. Marks are
// global per date, so each project writes to its own year (M 2065, D 2066), picks fresh dates and
// resets its marks.

const yearOf = (tag: string) => (tag === 'M' ? 2065 : 2066);

/** The cell of `row` that holds `text` exactly (a plain, non-interactive cell). */
const cellWith = (row: Locator, text: string) => row.getByRole('cell').filter({ hasText: new RegExp(`^${text}$`) });

/**
 * The hot row tint (contract "Hot row tint"): the inset left bar of a row — on the row itself for
 * phone rows (< 600 px), on its first cell in the table. '' when there is none.
 */
async function accentOf(row: Locator): Promise<string> {
  return row.evaluate((tr) => {
    const el = window.innerWidth < 600 ? tr : (tr.querySelector('td') as HTMLElement);
    const shadow = getComputedStyle(el).boxShadow;
    return shadow === 'none' ? '' : shadow;
  });
}

/** A held touch (~800 ms) at the middle of `target` (CDP touch events: Playwright has no long-press). */
async function longPress(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  expect(box, 'long-press target on screen').not.toBeNull();
  const x = box!.x + box!.width / 2;
  const y = box!.y + box!.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(800);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('Keikat: mark hot / not hot / reset from the row menu (right-click on desktop, long-press on phones)', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  const mobile = isMobile(testInfo);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  // Fresh dates per run (gigs pile up on a reused database): day d and d + 1 of a random month.
  const pad = (n: number) => String(n).padStart(2, '0');
  const month = pad(1 + Math.floor(Math.random() * 12));
  const d = 1 + Math.floor(Math.random() * 27);
  const one = `${year}-${month}-${pad(d)}`;
  const three = `${year}-${month}-${pad(d + 1)}`;
  // A rerun starts from automatic.
  await api(page).delete(`/hot-days/${one}`);
  await api(page).delete(`/hot-days/${three}`);
  await createEventViaApi(page, { startDate: one, venue: `Venue One ${s}` });
  for (const i of [1, 2, 3]) await createEventViaApi(page, { startDate: three, venue: `Venue Three ${s} ${i}` });

  await page.goto('/gigs');
  const oneRow = eventTable(page).getByRole('row').filter({ hasText: `Venue One ${s}` });
  const threeRow = eventTable(page).getByRole('row').filter({ hasText: `Venue Three ${s} 1` });
  await expect(oneRow).toBeVisible();
  const threeFlame = threeRow.getByRole('img', { name: /^Kuuma päivä: \d+ keikkaa$/ });
  await expect(threeFlame).toBeVisible();
  await expect(oneRow.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);
  // Hot row tint: a 3 px inset bar on hot rows only.
  await expect(threeRow).toHaveClass(/\bis-hot-day\b/);
  expect(await accentOf(threeRow)).toMatch(/inset/);
  expect(await accentOf(threeRow)).toMatch(/3px 0px 0px/);
  await expect(oneRow).not.toHaveClass(/\bis-hot-day\b/);
  expect(await accentOf(oneRow)).toBe('');
  const widthBefore = (await oneRow.boundingBox())!.width;

  const menu = page.getByRole('menu');
  /** Opens the row menu the way the device does; the URL stays on the list. */
  const openMenu = async (row: Locator, venue: string) => {
    const cell = cellWith(row, venue);
    if (mobile) await longPress(page, cell);
    else await cell.click({ button: 'right' });
    await expect(menu).toBeVisible();
    await expect(page).toHaveURL(/\/gigs(\?.*)?$/);
  };
  const itemNames = () => menu.getByRole('menuitem').allTextContents();

  // 1 gig: "Merkitse kuumaksi 🔥" → 🔥 (merkitty).
  await openMenu(oneRow, `Venue One ${s}`);
  await expect(menu).toHaveAccessibleName(/^Päivä /);
  expect(await itemNames()).toEqual(['Merkitse kuumaksi 🔥']);
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  // On screen.
  const box = (await menu.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await menu.getByRole('menuitem', { name: 'Merkitse kuumaksi 🔥' }).click();
  await expect(menu).toBeHidden();
  const marked = oneRow.getByRole('img', { name: 'Kuuma päivä (merkitty)' });
  await expect(marked).toBeVisible();
  await expect(marked).toHaveAttribute('title', 'Kuuma päivä (merkitty)');
  // The tint follows straight away; the row is not wider.
  await expect(oneRow).toHaveClass(/\bis-hot-day\b/);
  expect(await accentOf(oneRow)).toMatch(/inset/);
  expect((await oneRow.boundingBox())!.width).toBeCloseTo(widthBefore, 0);
  expect(await api(page).get(`/hot-days/marks?from=${one}&to=${one}`)).toEqual([
    expect.objectContaining({ date: one, hot: true }),
  ]);
  await expectNoHorizontalScroll(page, 'Keikat with a marked day');

  // 3 gigs: "Merkitse ei-kuumaksi" → no 🔥 on that date.
  await openMenu(threeRow, `Venue Three ${s} 1`);
  expect(await itemNames()).toEqual(['Merkitse ei-kuumaksi']);
  await menu.getByRole('menuitem', { name: 'Merkitse ei-kuumaksi' }).click();
  await expect(menu).toBeHidden();
  await expect(threeRow.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);
  await expect(threeRow).not.toHaveClass(/\bis-hot-day\b/);
  await expect(
    eventTable(page).getByRole('row').filter({ hasText: `Venue Three ${s} 3` }).getByRole('img', { name: /^Kuuma päivä/ }),
  ).toHaveCount(0);

  // Esc closes without a change.
  await openMenu(threeRow, `Venue Three ${s} 1`);
  expect(await itemNames()).toEqual(['Merkitse kuumaksi 🔥', 'Palauta automaattiseksi']);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // Reset both → automatic again.
  await openMenu(threeRow, `Venue Three ${s} 1`);
  await menu.getByRole('menuitem', { name: 'Palauta automaattiseksi' }).click();
  await expect(threeFlame).toBeVisible();
  await openMenu(oneRow, `Venue One ${s}`);
  expect(await itemNames()).toEqual(['Merkitse ei-kuumaksi', 'Palauta automaattiseksi']);
  await menu.getByRole('menuitem', { name: 'Palauta automaattiseksi' }).click();
  await expect(oneRow.getByRole('img', { name: /^Kuuma päivä/ })).toHaveCount(0);
  expect(await api(page).get(`/hot-days/marks?from=${one}&to=${three}`)).toEqual([]);

  // A plain tap / click still opens the gig.
  await cellWith(oneRow, `Venue One ${s}`).click({ force: true });
  await expect(page).toHaveURL(/\/gigs\/[^/?]+$/);

  if (mobile) return;

  // Desktop keyboard: Shift+F10 on the focused row link opens the same menu.
  await page.goto('/gigs');
  const link = oneRow.locator('a.event-link');
  await link.focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(link).toBeFocused();
  // The browser's own menu stays on the rest of the page (nothing of ours opens there).
  await page.getByRole('heading', { level: 1 }).click({ button: 'right' });
  await expect(menu).toHaveCount(0);
});
