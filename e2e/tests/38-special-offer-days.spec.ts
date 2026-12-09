import { api, expect, expectNoHorizontalScroll, signIn, tagOf, test } from './helpers';
import { suffix } from './events';
import { createClientViaApi, createOfferViaApi } from './offers';

// TASK-221 (api-contract "Special hot offer dates: juhannus and itsenäisyyspäivän aatto", owner
// request 2026-12-09): on the new-offer form juhannusperjantai / -lauantai and itsenäisyyspäivän
// aatto show their own hot badge even below 3 offers ("Juhannusperjantai 🔥🥂"), followed by
// "· N tarjousta" when the date also has ≥ 3 offers. Each project writes to its own year
// (M 2067, D 2068); names carry a random suffix.

const yearOf = (tag: string) => (tag === 'M' ? 2067 : 2068);

/** The Friday between 19 and 25 June of `year` (computed in UTC). */
function midsummerFriday(year: number): string {
  for (let d = 19; d <= 25; d++) {
    if (new Date(Date.UTC(year, 5, d)).getUTCDay() === 5) return `${year}-06-${d}`;
  }
  throw new Error(`no midsummer Friday in ${year}`);
}

/** The offer count on `date` (from the API), or 0 when it is not a hot offer date. */
async function offerCountOn(page: Parameters<typeof api>[0], date: string): Promise<number> {
  const days = (await api(page).get(`/hot-days?from=${date}&to=${date}&kind=offers`)) as { date: string; offerCount: number }[];
  return days.find((d) => d.date === date)?.offerCount ?? 0;
}

test('New offer: juhannusperjantai shows "Juhannusperjantai 🔥🥂" without offers; "· N tarjousta" with ≥ 3', async ({
  page,
}, testInfo) => {
  const tag = tagOf(testInfo);
  const year = yearOf(tag);
  await signIn(page, undefined, { selectedYear: year });
  const s = `${tag}${suffix()}`;
  const friday = midsummerFriday(year);
  const saturday = `${year}-06-${Number(friday.slice(-2)) + 1}`;
  const plain = `${year}-06-10`;

  await page.goto('/offers/new');
  const date = page.getByLabel('Tapahtumapäivä', { exact: true });
  await expect(date).toBeVisible();
  const special = page.locator('.hot-day-special');
  const plainBadge = page.getByText('Kuuma päivä 🔥', { exact: true });

  // Juhannusperjantai (fresh database: no offers there) → the special badge, no count.
  expect(await offerCountOn(page, friday)).toBe(0);
  await date.fill(friday);
  const fridayTag = page.getByText('Juhannusperjantai 🔥🥂', { exact: true });
  await expect(fridayTag).toBeVisible();
  await expect(page.locator('.field').filter({ has: date }).filter({ has: fridayTag })).toHaveCount(1);
  // The emoji are hidden from screen readers; the name is the text.
  await expect(fridayTag.locator('[aria-hidden="true"]')).toHaveText('🔥🥂');
  await expect(page.getByText(/tarjousta/)).toHaveCount(0);
  await expect(plainBadge).toHaveCount(0);
  await expectNoHorizontalScroll(page, 'new offer with the juhannus badge');

  // A plain June date without offers → nothing.
  await date.fill(plain);
  await expect(special).toHaveCount(0);
  await expect(plainBadge).toHaveCount(0);

  // Juhannuslauantai with 3 offers → name + "· N tarjousta" (N from the API).
  const client = await createClientViaApi(page, `Client ${s}`);
  for (const i of [1, 2, 3]) {
    await createOfferViaApi(page, { clientId: client.id, eventName: `Offer ${s} ${i}`, eventDate: saturday, venue: 'Venue X' });
  }
  const count = await offerCountOn(page, saturday);
  expect(count).toBeGreaterThanOrEqual(3);
  await date.fill(saturday);
  await expect(page.getByText('Juhannuslauantai 🔥🥂', { exact: true })).toBeVisible();
  await expect(page.getByText(`· ${count} tarjousta`, { exact: true })).toBeVisible();
  await expect(plainBadge).toHaveCount(0);
  await expectNoHorizontalScroll(page, 'new offer with the juhannus badge and count');
});
