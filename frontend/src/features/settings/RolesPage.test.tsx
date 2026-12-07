import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { errorResponse } from '../../mocks/util';
import { renderApp, signInMock } from '../../test/renderApp';

// Synthetic data only (BR-090): the 13 seeded roles (generic instrument names), "Role Q" etc.

/** Requests to /api/musician-roles… and /api/reference, with their bodies. */
function recordRequests(): { method: string; path: string; body: unknown }[] {
  const requests: { method: string; path: string; body: unknown }[] = [];
  server.events.on('request:start', ({ request }) => {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/musician-roles') && path !== '/api/reference') return;
    if (request.method === 'GET' || request.method === 'DELETE') {
      requests.push({ method: request.method, path, body: null });
      return;
    }
    void request
      .clone()
      .json()
      .then((body) => requests.push({ method: request.method, path, body }));
  });
  return requests;
}

const table = () => screen.getByRole('table', { name: 'Roolit' });
const row = (name: string) => within(table()).getByRole('row', { name });
const rowNames = () =>
  within(table())
    .getAllByRole('row')
    .map((r) => r.getAttribute('aria-label'))
    .filter(Boolean);
const role = (key: string) => db.reference.musicianRoles.find((r) => r.key === key)!;

async function openRoles() {
  const rendered = renderApp('/settings/roles');
  await screen.findByRole('table', { name: 'Roolit' });
  return rendered;
}

describe('settings: roles tab (TASK-211)', () => {
  beforeEach(() => {
    signInMock();
  });

  it('is a tab after Kokoonpanot and lists every role in order with FI / EN names, usage, Aktiivinen and Poista / hint', async () => {
    await openRoles();
    const tabs = screen.getByRole('navigation', { name: 'Asetusten osiot' });
    expect(within(tabs).getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Kokoonpanot',
      'Roolit',
      'Parametrit',
      'Referenssit',
      'Tietojen tuonti',
    ]);
    expect(within(tabs).getByRole('link', { name: 'Roolit' })).toHaveAttribute('aria-current', 'page');
    expect(rowNames()).toEqual(db.reference.musicianRoles.map((r) => r.nameFi));

    const voc = row('Laulu');
    expect(within(voc).getByRole('textbox', { name: 'Nimi suomeksi: Laulu' })).toHaveValue('Laulu');
    expect(within(voc).getByRole('textbox', { name: 'Nimi englanniksi: Laulu' })).toHaveValue('Vocals');
    expect(within(voc).getByRole('switch', { name: 'Aktiivinen: Laulu' })).toBeChecked();
    const lines = db.events.costLines.filter((l) => l.type === 'VOC').length;
    const people = db.events.people.filter((p) => p.roles.includes('VOC')).length;
    expect(voc).toHaveTextContent(`${lines} keikkariviä · 2 kokoonpanoa · ${people} henkilöä`);
    // In use → no Poista, a hint instead.
    expect(within(voc).queryByRole('button', { name: /Poista/ })).toBeNull();
    expect(within(voc).getByText('Käytössä – voit piilottaa')).toBeInTheDocument();
    // Unused (no lines, lineups or people) → Poista.
    const violin = row('Viulu');
    expect(violin).toHaveTextContent('0 keikkariviä · 0 kokoonpanoa · 0 henkilöä');
    expect(within(violin).getByRole('button', { name: 'Poista rooli: Viulu' })).toHaveTextContent('Poista');
    // Up disabled on the first row, down on the last.
    expect(within(voc).getByRole('button', { name: 'Siirrä ylös: Laulu' })).toBeDisabled();
    expect(within(row('DJ')).getByRole('button', { name: 'Siirrä alas: DJ' })).toBeDisabled();
  });

  it('singular usage texts and English labels', async () => {
    setLanguage('en');
    signInMock().language = 'en';
    db.events.people.find((p) => p.name === 'Person 9')!.roles = ['VIOLIN'];
    renderApp('/settings/roles');
    const roles = await screen.findByRole('table', { name: 'Roles' });
    const violin = within(roles).getByRole('row', { name: 'Viulu' });
    expect(violin).toHaveTextContent('0 gig lines · 0 lineups · 1 person');
    expect(within(violin).getByText('In use – you can hide it')).toBeInTheDocument();
    expect(within(violin).getByRole('switch', { name: 'Active: Viulu' })).toBeChecked();
  });

  it('adds a role (FI required, EN optional): appended last, notice, reference refetched; errors per field', async () => {
    const requests = recordRequests();
    const { user } = await openRoles();
    const fi = screen.getByRole('textbox', { name: 'Nimi suomeksi' });
    const en = screen.getByRole('textbox', { name: 'Nimi englanniksi (valinnainen)' });
    const add = screen.getByRole('button', { name: 'Lisää rooli' });

    await user.click(add);
    expect(await screen.findByText('Pakollinen tieto.')).toBeInTheDocument();
    expect(fi).toHaveFocus();
    await user.type(fi, 'x'.repeat(61));
    await user.click(add);
    expect(fi).toHaveAccessibleDescription('Teksti on liian pitkä.');
    expect(requests.filter((r) => r.method === 'POST')).toEqual([]);

    await user.clear(fi);
    await user.type(fi, 'basso');
    await user.click(add);
    expect(await screen.findByText('Samanniminen rooli on jo olemassa.')).toBeInTheDocument();

    await user.clear(fi);
    await user.type(fi, 'Rooli Q');
    await user.type(en, 'Role Q');
    const referenceCalls = requests.filter((r) => r.path === '/api/reference').length;
    await user.click(add);
    expect(await screen.findByText('Rooli lisätty: Rooli Q.')).toBeInTheDocument();
    await waitFor(() => expect(rowNames().at(-1)).toBe('Rooli Q'));
    expect(within(row('Rooli Q')).getByRole('textbox', { name: 'Nimi englanniksi: Rooli Q' })).toHaveValue('Role Q');
    expect(fi).toHaveValue('');
    expect(en).toHaveValue('');
    expect(requests.filter((r) => r.method === 'POST').map((r) => r.body)).toEqual([
      { nameFi: 'basso', nameEn: null },
      { nameFi: 'Rooli Q', nameEn: 'Role Q' },
    ]);
    await waitFor(() => expect(requests.filter((r) => r.path === '/api/reference').length).toBeGreaterThan(referenceCalls));
    expect(role('ROOLI_Q')).toMatchObject({ nameFi: 'Rooli Q', active: true });
  });

  it('renames inline (Enter saves); duplicate / required / too long are field errors; empty EN is sent as null', async () => {
    const requests = recordRequests();
    const { user } = await openRoles();
    const fi = within(row('Viulu')).getByRole('textbox', { name: 'Nimi suomeksi: Viulu' });
    await user.clear(fi);
    await user.type(fi, 'Kitara{Enter}');
    await waitFor(() => expect(fi).toHaveAccessibleDescription('Samanniminen rooli on jo olemassa.'));
    await user.clear(fi);
    await user.type(fi, '{Enter}');
    await waitFor(() => expect(fi).toHaveAccessibleDescription('Pakollinen tieto.'));
    await user.type(fi, 'Jousi{Enter}');
    await waitFor(() => expect(role('VIOLIN').nameFi).toBe('Jousi'));
    expect(await screen.findByRole('row', { name: 'Jousi' })).toBeInTheDocument();

    const en = within(row('Jousi')).getByRole('textbox', { name: 'Nimi englanniksi: Jousi' });
    await user.clear(en);
    await user.tab();
    await waitFor(() => expect(role('VIOLIN').nameEn).toBeNull());
    const patches = requests.filter((r) => r.method === 'PATCH');
    expect(patches.map((p) => [p.path, p.body])).toEqual([
      ['/api/musician-roles/VIOLIN', { nameFi: 'Kitara' }],
      ['/api/musician-roles/VIOLIN', { nameFi: 'Jousi' }],
      ['/api/musician-roles/VIOLIN', { nameEn: null }],
    ]);
  });

  it('server TOO_LONG on a name shows the field text', async () => {
    server.use(
      http.patch('/api/musician-roles/:key', () =>
        errorResponse(400, 'VALIDATION_ERROR', 'x', { nameEn: 'TOO_LONG' }),
      ),
    );
    const { user } = await openRoles();
    const en = within(row('DJ')).getByRole('textbox', { name: 'Nimi englanniksi: DJ' });
    await user.type(en, ' X{Enter}');
    await waitFor(() => expect(en).toHaveAccessibleDescription('Teksti on liian pitkä.'));
  });

  it('Aktiivinen switch hides / shows the role (muted row) with one PATCH each', async () => {
    const requests = recordRequests();
    const { user } = await openRoles();
    const sw = within(row('Basso')).getByRole('switch', { name: 'Aktiivinen: Basso' });
    await user.click(sw);
    await waitFor(() => expect(role('BASS').active).toBe(false));
    await waitFor(() => expect(row('Basso')).toHaveClass('is-inactive'));
    await user.click(sw);
    await waitFor(() => expect(role('BASS').active).toBe(true));
    await waitFor(() => expect(row('Basso')).not.toHaveClass('is-inactive'));
    expect(requests.filter((r) => r.method === 'PATCH').map((r) => r.body)).toEqual([{ active: false }, { active: true }]);
  });

  it('up / down reorder with PUT order (every key once), keyboard focus follows the role', async () => {
    const requests = recordRequests();
    const { user } = await openRoles();
    const keys = db.reference.musicianRoles.map((r) => r.key);
    const down = within(row('Laulu')).getByRole('button', { name: 'Siirrä alas: Laulu' });
    down.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(rowNames().slice(0, 2)).toEqual(['Taustalaulu', 'Laulu']));
    const put = requests.find((r) => r.method === 'PUT')!;
    expect(put.path).toBe('/api/musician-roles/order');
    expect(put.body).toEqual({ keys: ['BACKING_VOC', 'VOC', ...keys.slice(2)] });
    await waitFor(() => expect(within(row('Laulu')).getByRole('button', { name: 'Siirrä alas: Laulu' })).toHaveFocus());

    // Back to the top: "up" becomes disabled, the focus moves to "down".
    await user.click(within(row('Laulu')).getByRole('button', { name: 'Siirrä ylös: Laulu' }));
    await waitFor(() => expect(rowNames()[0]).toBe('Laulu'));
    await waitFor(() => expect(within(row('Laulu')).getByRole('button', { name: 'Siirrä alas: Laulu' })).toHaveFocus());
    expect(db.reference.musicianRoles.map((r) => r.key)).toEqual(keys);
  });

  it('a failed reorder shows an error and reloads the list', async () => {
    server.use(
      http.put('/api/musician-roles/order', () => errorResponse(400, 'VALIDATION_ERROR', 'x', { keys: 'INVALID_VALUE' })),
    );
    const { user } = await openRoles();
    await user.click(within(row('Laulu')).getByRole('button', { name: 'Siirrä alas: Laulu' }));
    expect(await screen.findByText(/^Järjestyksen tallennus epäonnistui/)).toBeInTheDocument();
    expect(rowNames()[0]).toBe('Laulu');
  });

  it('deletes an unused role after confirming; ROLE_IN_USE (used meanwhile) shows the in-use text', async () => {
    const { user } = await openRoles();
    await user.click(within(row('Viulu')).getByRole('button', { name: 'Poista rooli: Viulu' }));
    let dialog = screen.getByRole('dialog', { name: 'Poista rooli' });
    expect(dialog).toHaveTextContent('Poistetaanko rooli Viulu?');
    await user.click(within(dialog).getByRole('button', { name: 'Poista' }));
    expect(await screen.findByText('Rooli poistettu: Viulu.')).toBeInTheDocument();
    await waitFor(() => expect(rowNames()).not.toContain('Viulu'));
    expect(db.reference.musicianRoles.some((r) => r.key === 'VIOLIN')).toBe(false);

    server.use(http.delete('/api/musician-roles/:key', () => errorResponse(409, 'ROLE_IN_USE', 'x')));
    await user.click(within(row('Pasuuna')).getByRole('button', { name: 'Poista rooli: Pasuuna' }));
    dialog = screen.getByRole('dialog', { name: 'Poista rooli' });
    await user.click(within(dialog).getByRole('button', { name: 'Poista' }));
    expect(
      await within(dialog).findByText('Rooli on käytössä, joten sitä ei voi poistaa. Voit piilottaa sen.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Poista' })).toBeDisabled();
  });

  it('load error shows a retry', async () => {
    server.use(http.get('/api/musician-roles', () => errorResponse(500, 'VALIDATION_ERROR', 'x')));
    renderApp('/settings/roles');
    expect(await screen.findByRole('button', { name: 'Yritä uudelleen' })).toBeInTheDocument();
  });
});
