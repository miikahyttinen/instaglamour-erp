// Accountant role on the people pages (api-contract "Accountant role", TASK-204): role choice when
// granting and changing, role error texts, "Kirjanpitäjä" tags, "only partners" filter. Synthetic.
import { screen, waitFor, within } from '@testing-library/react';
import { act } from 'react';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { DESKTOP_QUERY, TABLET_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { errorResponse } from '../../mocks/util';
import { person } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { renderApp, signInMock } from '../../test/renderApp';

const byName = (name: string) => db.partners.find((p) => p.name === name)!;
const roleSelect = () => screen.getByRole('combobox', { name: 'Rooli' });

function recordPartnerPuts() {
  const bodies: unknown[] = [];
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'PUT' && new URL(request.url).pathname.endsWith('/partner')) {
      void request.clone().json().then((b: unknown) => bodies.push(b));
    }
  });
  return bodies;
}

describe('accountant role on the people pages (TASK-204)', () => {
  beforeEach(() => {
    signInMock();
  });
  afterEach(() => {
    server.events.removeAllListeners();
  });

  it('people list: "Kirjanpitäjä" tag; "only partners" leaves accountants out', async () => {
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp('/people');
    const table = await screen.findByRole('table', { name: 'Henkilöt' });
    const row = (name: string) => within(table).getByRole('link', { name }).closest('tr')!;
    expect(within(row('Accountant A')).getByText('Kirjanpitäjä')).toHaveClass('tag');
    expect(within(row('Accountant A')).queryByText('Osakas')).not.toBeInTheDocument();
    expect(within(row('Partner A')).getByText('Osakas')).toHaveClass('tag');

    await user.click(screen.getByRole('checkbox', { name: 'Näytä vain osakkaat' }));
    await waitFor(() => expect(within(table).queryByRole('link', { name: 'Accountant A' })).not.toBeInTheDocument());
    expect(within(table).getAllByRole('link').map((l) => l.textContent)).toEqual(['Partner A', 'Partner B', 'Partner C']);
  });

  it('"only partners" also drops accountants when the API includes them', async () => {
    // A backend whose ?partner=true counts every sign-in user.
    server.use(
      http.get('/api/people', async ({ request }) => {
        // The inner call falls through to the normal mock handler.
        if (request.headers.get('x-inner')) return undefined;
        const url = new URL(request.url);
        url.searchParams.delete('partner');
        const response = await fetch(url, { headers: { 'x-inner': '1' } });
        const all = (await response.json()) as { partner: { active: boolean } | null }[];
        return Response.json(all.filter((p) => p.partner?.active));
      }),
    );
    renderApp('/people?partner=true');
    await screen.findByRole('link', { name: 'Partner A' });
    expect(screen.queryByRole('link', { name: 'Accountant A' })).not.toBeInTheDocument();
  });

  it('person page of an accountant: tag, switch "Kirjanpitäjä", role select → Osakas', async () => {
    const puts = recordPartnerPuts();
    const accountant = byName('Accountant A');
    const { user } = renderApp(`/people/${accountant.personId}`);
    const head = (await screen.findByRole('heading', { level: 1, name: 'Accountant A' })).closest('.page-head')!;
    expect(within(head as HTMLElement).getByText('Kirjanpitäjä')).toHaveClass('tag');
    expect(screen.getByRole('switch', { name: 'Kirjanpitäjä' })).toBeChecked();
    expect(roleSelect()).toHaveValue('ACCOUNTANT');
    expect(roleSelect()).toHaveAccessibleDescription('Kirjanpitäjä näkee vain Laskutuksen ja Ostotilaukset.');
    expect(within(roleSelect()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Osakas', 'Kirjanpitäjä']);

    await user.selectOptions(roleSelect(), 'Osakas');
    await waitFor(() => expect(accountant.role).toBe('PARTNER'));
    expect(puts).toEqual([{ email: 'accountant@example.com', role: 'PARTNER' }]);
    expect(await screen.findByRole('switch', { name: 'Osakas' })).toBeChecked();
  });

  it('changes a partner to an accountant; editing the email keeps the role', async () => {
    const puts = recordPartnerPuts();
    const b = byName('Partner B');
    const { user } = renderApp(`/people/${b.personId}`);
    await screen.findByRole('switch', { name: 'Osakas' });
    await user.selectOptions(roleSelect(), 'Kirjanpitäjä');
    await waitFor(() => expect(b.role).toBe('ACCOUNTANT'));
    expect(await screen.findByRole('switch', { name: 'Kirjanpitäjä' })).toBeChecked();

    const email = screen.getByRole('textbox', { name: 'Google-sähköposti' });
    await user.clear(email);
    await user.type(email, 'partner.b2@example.com{Enter}');
    await waitFor(() => expect(b.email).toBe('partner.b2@example.com'));
    expect(puts.at(-1)).toEqual({ email: 'partner.b2@example.com', role: 'ACCOUNTANT' });
    expect(b.role).toBe('ACCOUNTANT');
  });

  it("the signed-in partner's own role is disabled with a note", async () => {
    renderApp(`/people/${byName('Partner A').personId}`);
    await screen.findByRole('switch', { name: 'Osakas' });
    expect(roleSelect()).toBeDisabled();
    expect(roleSelect()).toHaveAccessibleDescription('Et voi muuttaa omaa rooliasi.');
  });

  it.each([
    ['LAST_PARTNER', 'Viimeistä osakasta ei voi muuttaa kirjanpitäjäksi.'],
    ['CANNOT_REMOVE_SELF', 'Et voi muuttaa omaa rooliasi.'],
  ] as const)('a 409 %s on a role change shows its own text', async (code, message) => {
    server.use(http.put('/api/people/:id/partner', () => errorResponse(409, code, 'No')));
    const b = byName('Partner B');
    const { user } = renderApp(`/people/${b.personId}`);
    await screen.findByRole('switch', { name: 'Osakas' });
    await user.selectOptions(roleSelect(), 'Kirjanpitäjä');
    expect(await screen.findByText(message)).toHaveClass('field-error');
    expect(b.role).toBe('PARTNER');
  });

  it('grants accountant access: role choice in the dialog, button and notice follow it', async () => {
    const puts = recordPartnerPuts();
    const target = person('Person 1');
    const { user } = renderApp(`/people/${target.id}`);
    await user.click(await screen.findByRole('switch', { name: 'Osakas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tee osakkaaksi: Person 1' });
    const group = within(dialog).getByRole('group', { name: 'Rooli' });
    expect(within(group).getByRole('radio', { name: 'Osakas' })).toBeChecked();
    await user.click(within(group).getByRole('radio', { name: 'Kirjanpitäjä' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Google-sähköposti' }), 'person.1@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Tee kirjanpitäjäksi' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(puts).toEqual([{ email: 'person.1@example.com', role: 'ACCOUNTANT' }]);
    expect(await screen.findByText('Person 1 on nyt kirjanpitäjä.')).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'Kirjanpitäjä' })).toBeChecked();
    // An accountant is not a partner: it keeps its freelancer link (contract clarification, BR-113).
    expect(await screen.findByText('Freelancer-linkki')).toBeInTheDocument();
  });

  it('a 409 LAST_PARTNER in the grant dialog shows the role text', async () => {
    server.use(http.put('/api/people/:id/partner', () => errorResponse(409, 'LAST_PARTNER', 'No')));
    const { user } = renderApp(`/people/${person('Person 1').id}`);
    await user.click(await screen.findByRole('switch', { name: 'Osakas' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: 'Google-sähköposti' }), 'person.1@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Tee osakkaaksi' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Viimeistä osakasta ei voi muuttaa kirjanpitäjäksi.');
  });

  it('removing an accountant uses accountant texts', async () => {
    const accountant = byName('Accountant A');
    const { user } = renderApp(`/people/${accountant.personId}`);
    await user.click(await screen.findByRole('switch', { name: 'Kirjanpitäjä' }));
    const dialog = await screen.findByRole('dialog', { name: 'Poista kirjanpitäjän oikeudet: Accountant A' });
    await user.click(within(dialog).getByRole('button', { name: 'Poista oikeudet' }));
    expect(await screen.findByText('Accountant A ei ole enää kirjanpitäjä.')).toBeInTheDocument();
    expect(accountant.active).toBe(false);
  });

  it('English texts', async () => {
    renderApp(`/people/${byName('Accountant A').personId}`);
    await screen.findByRole('switch', { name: 'Kirjanpitäjä' });
    act(() => setLanguage('en'));
    expect(await screen.findByRole('switch', { name: 'Accountant' })).toBeChecked();
    const role = screen.getByRole('combobox', { name: 'Role' });
    expect(within(role).getAllByRole('option').map((o) => o.textContent)).toEqual(['Partner', 'Accountant']);
    expect(screen.getByText('Accountant', { selector: '.tag' })).toBeInTheDocument();
  });
});
