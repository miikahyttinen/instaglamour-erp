import { createEventViaApi, suffix } from './events';
import { api, expect, expectNoHorizontalScroll, isMobile, signIn, tagOf, test } from './helpers';

// TASK-205 / TASK-065 (api-contract "Partner colour badges"): the colour of a partner is data,
// picked on the person page (8 swatches + "none", PATCH /api/people/{id}/partner), and every
// partner name shown as a value is a badge in that colour: 6 px radius, body font in normal case,
// tag height. Each project writes to its own year (M 2057, D 2058). The spec picks a colour other
// than the current one and restores the original at the end, so reruns pass.

const COLOURS = { RED: 'Punainen', YELLOW: 'Keltainen' } as const;

test('person page colour → the partner is a badge in that colour on the event list', async ({ page }, testInfo) => {
  const year = tagOf(testInfo) === 'M' ? 2057 : 2058;
  const me = await signIn(page, undefined, { selectedYear: year });
  const ref = (await api(page).get('/reference')) as { partners: { id: string; color: string | null }[] };
  const original = ref.partners.find((p) => p.id === me.id)?.color ?? null;
  const target: keyof typeof COLOURS = original === 'RED' ? 'YELLOW' : 'RED';

  const s = `${tagOf(testInfo)}${suffix()}`;
  await createEventViaApi(page, { startDate: `${year}-06-15`, venue: `Venue ${s}` });

  // Person page: the colour group, a radio per colour; picking one saves one PATCH.
  await page.goto(`/people/${me.personId}`);
  const group = page.getByRole('group', { name: 'Väri', exact: true });
  await expect(group.getByRole('radio')).toHaveCount(9);
  const patch = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith(`/api/people/${me.personId}/partner`));
  // The radio is visually hidden; the swatch (its label) is what a user clicks.
  const radio = group.getByRole('radio', { name: COLOURS[target], exact: true });
  await group.getByTitle(COLOURS[target], { exact: true }).click();
  await expect(radio).toBeChecked();
  expect((await patch).postDataJSON()).toEqual({ color: target });
  const preview = group.locator('.partner-color-preview .partner-badge');
  await expect(preview).toHaveText(me.name);
  await expect(preview).toHaveAttribute('data-partner-color', target);
  await expect(group.locator('.inline-state')).toHaveClass(/is-saved/);
  const after = (await api(page).get('/reference')) as { partners: { id: string; color: string | null }[] };
  expect(after.partners.find((p) => p.id === me.id)?.color).toBe(target);

  // Event list: the Tuottajat row (all widths) is a badge and, from 1100 px, the Myyjä cell a select in the colour.
  await page.goto('/gigs');
  const producers = page.getByRole('table', { name: 'Tuottajat', exact: true });
  const producerBadge = producers.getByRole('rowheader', { name: me.name, exact: true }).locator('.partner-badge');
  await expect(producerBadge).toHaveAttribute('data-partner-color', target);
  const style = await producerBadge.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      radius: cs.borderTopLeftRadius,
      transform: cs.textTransform,
      font: cs.fontFamily,
      height: el.getBoundingClientRect().height,
      bg: cs.backgroundColor,
    };
  });
  expect(style.radius).toBe('6px');
  expect(style.transform).toBe('none');
  expect(style.font).toMatch(/Afacad/);
  expect(style.height).toBeLessThanOrEqual(23);
  expect(style.bg).not.toBe('rgba(0, 0, 0, 0)');

  // TASK-209 (api-contract "Compact partner badges and selects"): every badge has the same fixed
  // size (22 px high, one width token), centred text, the full name as tooltip. The seed partners
  // share the first word "Partner", so they keep their full names.
  await expect(producerBadge).toHaveAttribute('title', me.name);
  await expect(producerBadge).toHaveText(me.name);
  const sizes = await producers.locator('.partner-badge').evaluateAll((els) =>
    els.map((el) => ({ w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, align: getComputedStyle(el).textAlign })),
  );
  expect(sizes.length).toBeGreaterThan(1);
  for (const size of sizes) {
    expect(size.h).toBeCloseTo(22, 0);
    expect(size.w).toBeCloseTo(sizes[0]!.w, 0);
    expect(size.align).toBe('center');
  }

  // People list (the name is the row's identity): the full name, sized to it — not the fixed width.
  await page.goto('/people');
  const listBadge = page.getByRole('table', { name: 'Henkilöt' }).locator('.partner-badge').filter({ hasText: me.name }).first();
  await expect(listBadge).toHaveClass(/partner-badge-full/);
  await expect(listBadge.getByRole('link', { name: me.name, exact: true })).toBeVisible();
  await page.goto('/gigs');

  if (!isMobile(testInfo)) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const row = page.getByRole('table', { name: 'Keikkalista', exact: true }).getByRole('row').filter({ hasText: `Venue ${s}` });
    // TASK-206: the Myyjä cell is an inline partner select drawn in the partner's badge colour.
    const seller = row.locator('td[data-label="Myyjä"] .partner-select');
    await expect(seller).toHaveClass(new RegExp(`partner-badge-${target.toLowerCase()}`));
    await expect(seller.locator('option:checked')).toHaveText(me.name);
    for (const width of [600, 1100, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expectNoHorizontalScroll(page, `Keikat ${width} px`);
    }
  } else {
    await expectNoHorizontalScroll(page, 'Keikat 375 px');
  }

  // Restore the seeded colour.
  await api(page).patch(`/people/${me.personId}/partner`, { color: original });
});
