import type { Page } from '@playwright/test';
import { api, editInline, expect, expectNoHorizontalScroll, fiInput, goNav, signIn, tagOf, test } from './helpers';
import { costField, costLine, createEventViaApi, suffix } from './events';

// Settings → Roolit (TASK-211, needs the role configuration backend TASK-066; contract "Role
// configuration — musician roles become data"): add a role, give it to a person, add it as a cost
// line on a gig, rename it (the gig shows the new name), hide it (not offered for new lines, still
// shown on the existing line and the person), delete blocked while in use; reorder and delete an
// unused role. Synthetic names only (BR-090); every role name carries the project tag + a suffix.

interface Role {
  key: string;
  nameFi: string;
  nameEn: string | null;
  sortOrder: number;
  active: boolean;
  usage: { costLines: number; lineups: number; people: number };
}

const rolesTable = (page: Page) => page.getByRole('table', { name: 'Roolit' });
const roleRow = (page: Page, name: string) => rolesTable(page).getByRole('row', { name, exact: true });
const costTable = (page: Page) => page.getByRole('table', { name: 'Kulut ja miehitys' });
const draftType = (page: Page) => costTable(page).getByLabel('Tyyppi: Uusi kulurivi', { exact: true });

async function roleList(page: Page): Promise<Role[]> {
  return (await api(page).get('/musician-roles')) as Role[];
}

async function roleNamed(page: Page, nameFi: string): Promise<Role> {
  const role = (await roleList(page)).find((r) => r.nameFi === nameFi);
  if (!role) throw new Error(`No role ${nameFi}`);
  return role;
}

/** Adds a role through the add form under the table and waits for the POST. */
async function addRole(page: Page, nameFi: string, nameEn?: string) {
  await page.getByLabel('Nimi suomeksi', { exact: true }).fill(nameFi);
  if (nameEn) await page.getByLabel('Nimi englanniksi (valinnainen)', { exact: true }).fill(nameEn);
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/musician-roles',
  );
  await page.getByRole('button', { name: 'Lisää rooli', exact: true }).click();
  expect((await created).status()).toBe(201);
  await expect(page.getByText(`Rooli lisätty: ${nameFi}.`)).toBeVisible();
  await expect(roleRow(page, nameFi)).toBeVisible();
}

/** Opens a draft cost line on the gig page and returns the musician option labels of its type select. */
async function musicianTypeOptions(page: Page): Promise<string[]> {
  await page.getByRole('button', { name: '+ Lisää rivi', exact: true }).click();
  const labels = await draftType(page).locator('optgroup').first().locator('option').allTextContents();
  await draftType(page).press('Escape');
  await expect(costLine(page, 'Uusi kulurivi')).toHaveCount(0);
  return labels;
}

test('roles: add, give to a person, use on a gig, rename, hide; delete blocked while in use', async ({ page }, testInfo) => {
  await signIn(page);
  const tag = `${tagOf(testInfo)}${suffix()}`;
  const name = `Rooli ${tag}`;
  const renamed = `Rooli ${tag} uusi`;
  const personName = `Person ${tag}`;
  const venue = `Venue ${tag}`;

  // Menu → Asetukset → Roolit tab: the seeded roles in order.
  await page.goto('/');
  await goNav(page, 'Asetukset');
  const tabs = page.getByRole('navigation', { name: 'Asetusten osiot' });
  await tabs.getByRole('link', { name: 'Roolit', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/settings/roles');
  await expect(tabs.getByRole('link', { name: 'Roolit', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(roleRow(page, 'Basso')).toBeVisible();
  const before = await roleList(page);
  await expect(rolesTable(page).getByRole('row').filter({ has: page.getByRole('cell') })).toHaveCount(before.length);
  await expectNoHorizontalScroll(page, 'roles tab');

  // Add form: REQUIRED and DUPLICATE (case-insensitive) on the field, then a new role, last + active.
  await page.getByRole('button', { name: 'Lisää rooli', exact: true }).click();
  await expect(page.getByLabel('Nimi suomeksi', { exact: true })).toHaveAccessibleDescription('Pakollinen tieto.');
  await page.getByLabel('Nimi suomeksi', { exact: true }).fill('BASSO');
  await page.getByRole('button', { name: 'Lisää rooli', exact: true }).click();
  await expect(page.getByLabel('Nimi suomeksi', { exact: true })).toHaveAccessibleDescription(
    'Samanniminen rooli on jo olemassa.',
  );
  await addRole(page, name, `Role ${tag}`);
  const role = await roleNamed(page, name);
  expect(role.key).toMatch(/^[A-Z0-9_]{1,40}$/);
  expect(role).toMatchObject({ nameEn: `Role ${tag}`, active: true });
  expect((await roleList(page)).at(-1)!.key).toBe(role.key);
  await expect(roleRow(page, name)).toContainText('0 keikkariviä · 0 kokoonpanoa · 0 henkilöä');
  await expect(roleRow(page, name).getByRole('button', { name: `Poista rooli: ${name}` })).toBeVisible();

  // Give it to a new person on the person page (roles checkbox list).
  const { person } = (await api(page).post('/people', { name: personName })) as { person: { id: string } };
  await page.goto(`/people/${person.id}`);
  const roles = page.getByRole('group', { name: 'Roolit' });
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes(`/api/people/${person.id}`));
  await roles.getByRole('checkbox', { name, exact: true }).check();
  expect((await saved).ok()).toBeTruthy();
  const people = (await api(page).get('/people?active=all')) as { id: string; roles: string[] }[];
  expect(people.find((p) => p.id === person.id)!.roles).toEqual([role.key]);

  // Add it as a cost line on a gig: the picker offers the person (has the role).
  const event = await createEventViaApi(page, { startDate: tagOf(testInfo) === 'M' ? '2026-12-16' : '2026-12-17', venue });
  await page.goto(`/gigs/${event.id}`);
  await expect(costTable(page)).toBeVisible();
  await page.getByRole('button', { name: '+ Lisää rivi', exact: true }).click();
  await draftType(page).selectOption({ label: name });
  await costTable(page).getByLabel('Henkilö: Uusi kulurivi', { exact: true }).selectOption({ label: personName });
  await costTable(page).getByLabel('Budjetti: Uusi kulurivi', { exact: true }).fill(fiInput(10000));
  const posted = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/cost-lines'));
  await page.getByRole('heading', { level: 1 }).click(); // focus leaves the row → saved
  expect((await posted).status()).toBe(201);
  await expect(costLine(page, name)).toBeVisible();
  await expect(costField(page, 'Henkilö', name)).toHaveValue(person.id);

  // In use now: usage counts, no Poista (hint instead); the API refuses the delete.
  await page.goto('/settings/roles');
  await expect(roleRow(page, name)).toContainText('1 keikkarivi · 0 kokoonpanoa · 1 henkilö');
  await expect(roleRow(page, name).getByRole('button', { name: /^Poista/ })).toHaveCount(0);
  await expect(roleRow(page, name)).toContainText('Käytössä – voit piilottaa');
  const refused = await api(page).raw.delete(`/api/musician-roles/${role.key}`);
  expect(refused.status()).toBe(409);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('ROLE_IN_USE');

  // Rename inline (Enter saves) → the gig shows the new name; the key stays.
  const body = await editInline(page, roleRow(page, name).getByLabel(`Nimi suomeksi: ${name}`, { exact: true }), renamed, {
    commit: 'Enter',
  });
  expect(body).toEqual({ nameFi: renamed });
  await expect(roleRow(page, renamed)).toBeVisible();
  expect((await roleNamed(page, renamed)).key).toBe(role.key);
  await page.goto(`/gigs/${event.id}`);
  await expect(costLine(page, renamed)).toBeVisible();
  await expect(costLine(page, name)).toHaveCount(0);
  expect(await musicianTypeOptions(page)).toContain(renamed);

  // Hide it (Aktiivinen off): muted row; not offered for new lines, still shown on the existing
  // line and on the person.
  await page.goto('/settings/roles');
  const active = roleRow(page, renamed).getByRole('switch', { name: `Aktiivinen: ${renamed}` });
  const patched = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes(`/api/musician-roles/${role.key}`));
  await active.click();
  expect((await patched).request().postDataJSON()).toEqual({ active: false });
  await expect(active).not.toBeChecked();
  await expect(roleRow(page, renamed)).toHaveClass(/is-inactive/);
  const reference = (await api(page).get('/reference')) as { costTypes: { musicianRoles: string[]; personRoles: string[] } };
  expect(reference.costTypes.musicianRoles).not.toContain(role.key);
  expect(reference.costTypes.personRoles).not.toContain(role.key);

  await page.goto(`/gigs/${event.id}`);
  await expect(costLine(page, renamed)).toBeVisible();
  expect(await musicianTypeOptions(page)).not.toContain(renamed);
  await page.goto(`/people/${person.id}`);
  await expect(page.getByRole('group', { name: 'Roolit' }).getByRole('checkbox', { name: renamed, exact: true })).toBeChecked();
  await expectNoHorizontalScroll(page, 'person page with a hidden role');

  // A new cost line with the hidden role is refused by the API.
  const line = await api(page).raw.post(`/api/events/${event.id}/cost-lines`, {
    data: { type: role.key, personId: null, description: null, budgetedCents: 0 },
  });
  expect(line.status()).toBe(400);
});

test('roles: reorder with the arrow buttons (keyboard), delete an unused role', async ({ page }, testInfo) => {
  await signIn(page);
  const tag = `${tagOf(testInfo)}${suffix()}`;
  const first = `Rooli ${tag} A`;
  const second = `Rooli ${tag} B`;
  await page.goto('/settings/roles');
  await expect(roleRow(page, 'Basso')).toBeVisible();
  await addRole(page, first);
  await addRole(page, second);

  // Move B up with the keyboard: one PUT with every key; B is now before A; focus stays on B.
  const up = roleRow(page, second).getByRole('button', { name: `Siirrä ylös: ${second}` });
  await up.focus();
  const put = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/musician-roles/order'));
  await page.keyboard.press('Enter');
  const sent = (await put).request().postDataJSON() as { keys: string[] };
  const list = await roleList(page);
  expect(sent.keys).toHaveLength(list.length);
  const keyA = list.find((r) => r.nameFi === first)!.key;
  const keyB = list.find((r) => r.nameFi === second)!.key;
  expect(list.findIndex((r) => r.key === keyB)).toBe(list.findIndex((r) => r.key === keyA) - 1);
  await expect(roleRow(page, second).getByRole('button', { name: `Siirrä ylös: ${second}` })).toBeFocused();
  // The order is the order of the choices (gig cost line type select).
  const event = await createEventViaApi(page, { startDate: '2026-12-18', venue: `Venue ${tag}` });
  await page.goto(`/gigs/${event.id}`);
  const options = await musicianTypeOptions(page);
  expect(options.indexOf(second)).toBe(options.indexOf(first) - 1);

  // Delete both unused roles (confirm dialog).
  await page.goto('/settings/roles');
  for (const name of [first, second]) {
    await roleRow(page, name).getByRole('button', { name: `Poista rooli: ${name}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Poista rooli' });
    await expect(dialog).toContainText(`Poistetaanko rooli ${name}?`);
    await dialog.getByRole('button', { name: 'Poista', exact: true }).click();
    await expect(page.getByText(`Rooli poistettu: ${name}.`)).toBeVisible();
    await expect(roleRow(page, name)).toHaveCount(0);
  }
  expect((await roleList(page)).some((r) => r.key === keyA || r.key === keyB)).toBe(false);
  await expectNoHorizontalScroll(page, 'roles tab after delete');
});
