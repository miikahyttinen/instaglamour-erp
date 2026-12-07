// Accountant session (api-contract "Accountant role", TASK-204): only Laskutus and Ostotilaukset,
// start page /invoicing, every other route → /invoicing, no forbidden requests, gig and person
// links as plain text, PO actions as for partners. Synthetic data only.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DESKTOP_QUERY, TABLET_QUERY } from '../lib/useMediaQuery';
import { db } from '../mocks/data';
import { addInvoiceRow } from '../mocks/eventStore';
import { server } from '../mocks/server';
import { addMockEvent, partnerA, person, staffMockEvent, TEST_YEAR } from '../test/eventFixtures';
import { installMatchMedia } from '../test/matchMedia';
import { addMockPurchaseOrder, clearPurchaseOrders } from '../test/purchaseOrderFixtures';
import { ACCOUNTANT_EMAIL, renderApp, signInMock } from '../test/renderApp';

const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s/g, ' ');
const laskutusHeading = () => screen.findByRole('heading', { level: 1, name: 'Laskutus' });

/** Every API response status during the test (403s would mean a forbidden call). */
function recordResponses() {
  const seen: { url: string; status: number }[] = [];
  const listener = ({ request, response }: { request: Request; response: Response }) => {
    seen.push({ url: `${request.method} ${new URL(request.url).pathname}`, status: response.status });
  };
  server.events.on('response:mocked', listener);
  return {
    forbidden: () => seen.filter((r) => r.status === 403).map((r) => r.url),
    urls: () => seen.map((r) => r.url),
    stop: () => server.events.removeListener('response:mocked', listener),
  };
}

describe('accountant session', () => {
  let responses: ReturnType<typeof recordResponses>;
  beforeEach(() => {
    signInMock(ACCOUNTANT_EMAIL);
    responses = recordResponses();
  });
  afterEach(() => {
    responses.stop();
    server.events.removeAllListeners();
  });

  it('starts on Laskutus; the menu has only Laskutus and Ostotilaukset; no forbidden calls', async () => {
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp('/');
    expect(await laskutusHeading()).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Päävalikko' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Laskutus', 'Ostotilaukset']);
    // Language and sign out stay in the top bar.
    expect(screen.getByRole('button', { name: /Kirjaudu ulos/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /English|Kieli|Language/ })).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: 'Ostotilaukset' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ostotilaukset' })).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Ostotilausten muutokset' });
    await waitFor(() => expect(responses.urls()).toContain('GET /api/people'));
    expect(responses.forbidden()).toEqual([]);
    // Only allowed endpoints were called (no year page, events, tasks…).
    for (const url of responses.urls()) {
      expect(url).toMatch(/^(GET|PATCH) \/api\/(me|reference|invoice-rows|purchase-orders|people)\b/);
    }
  });

  it('phone drawer: two menu items plus language, theme and sign out', async () => {
    const { user } = renderApp('/invoicing');
    await laskutusHeading();
    await user.click(screen.getByRole('button', { name: 'Valikko' }));
    const drawer = screen.getByRole('dialog', { name: 'Päävalikko' });
    const nav = within(drawer).getByRole('navigation', { name: 'Päävalikko' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Laskutus', 'Ostotilaukset']);
    expect(within(drawer).getByRole('button', { name: /Kirjaudu ulos/ })).toBeInTheDocument();
  });

  it.each(['/for-me', '/my-gigs', '/gigs', '/events', '/offers/new', '/people', '/clients', '/tasks', '/hours', '/budget', '/settings', '/year', '/no-such-page'])(
    '%s redirects to Laskutus without calling a forbidden endpoint',
    async (path) => {
      renderApp(path);
      expect(await laskutusHeading()).toBeInTheDocument();
      expect(responses.forbidden()).toEqual([]);
    },
  );

  it('a gig or person page link redirects to Laskutus', async () => {
    const event = addMockEvent();
    renderApp(`/gigs/${event.id}`);
    expect(await laskutusHeading()).toBeInTheDocument();
    expect(responses.forbidden()).toEqual([]);
  });

  it('Laskutus: the gig is plain text; marking a row sent works (PATCH only status)', async () => {
    db.events.invoiceRows.length = 0;
    const event = addMockEvent({ startDate: '2030-03-01', lineupName: 'Band One' });
    addInvoiceRow(db.events, event, { description: 'Ennakko', amountCents: 50000, status: 'NOT_SENT' }, partnerA().id);
    const bodies: unknown[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'PATCH' && new URL(request.url).pathname.startsWith('/api/invoice-rows/')) {
        void request.clone().json().then((b: unknown) => bodies.push(b));
      }
    });
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp('/invoicing');
    const table = await screen.findByRole('table', { name: 'Laskurivit' });
    expect(within(table).queryByRole('link')).not.toBeInTheDocument();
    expect(within(table).getByText('Band One')).toBeInTheDocument();
    expect(within(table).getByText('Band One').closest('.inv-gig-text')).toHaveAttribute('title', 'Band One · Venue X');

    const status = within(table).getByRole('combobox', { name: 'Tila: Ennakko · 1.3.2030 Band One' });
    await user.selectOptions(status, 'Lähetetty');
    await waitFor(() => expect(db.events.invoiceRows[0]!.status).toBe('SENT'));
    expect(bodies).toEqual([{ status: 'SENT' }]);
    await waitFor(() => expect(status).toHaveValue('SENT'));
    expect(responses.forbidden()).toEqual([]);
  });

  it('purchase orders: name and gigs as plain text; pay, unpay and cancel work; actor is the accountant', async () => {
    clearPurchaseOrders();
    const { po } = addMockPurchaseOrder({ venue: 'Venue X' });
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp(`/purchase-orders/${po.id}`);
    await screen.findByRole('heading', { level: 1, name: po.number });
    expect(screen.queryByRole('link', { name: 'Person 1' })).not.toBeInTheDocument();
    expect(text(document.querySelector('.po-facts') as HTMLElement)).toContain('Person 1');
    const lines = screen.getByRole('table', { name: 'Ostotilauksen palkkiot' });
    expect(within(lines).queryByRole('link')).not.toBeInTheDocument();
    expect(within(lines).queryByRole('columnheader', { name: 'Keikka' })).not.toBeInTheDocument();
    expect(text(lines)).toContain('Venue X');

    await user.click(screen.getByRole('button', { name: 'Merkitse maksetuksi' }));
    expect(await screen.findByText(/^Maksettu /)).toHaveClass('tag-ok');
    await waitFor(() => expect(text(screen.getByRole('table', { name: 'Historia' }))).toContain('Accountant A'));

    await user.click(screen.getByRole('button', { name: 'Peru maksu' }));
    const unpay = screen.getByRole('dialog', { name: 'Peru maksu' });
    await user.click(within(unpay).getByRole('button', { name: 'Peru maksu' }));
    expect(await screen.findByRole('button', { name: 'Merkitse maksetuksi' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Peru ostotilaus' }));
    const cancel = screen.getByRole('dialog', { name: 'Peru ostotilaus' });
    await user.type(within(cancel).getByRole('textbox', { name: 'Syy' }), 'Wrong fee.');
    await user.click(within(cancel).getByRole('button', { name: 'Peru ostotilaus' }));
    expect(await screen.findByText('Peruttu', { selector: '.tag' })).toBeInTheDocument();
    expect(responses.forbidden()).toEqual([]);
  });

  it('purchase orders: the list pays in one click and creates a PO by hand', async () => {
    clearPurchaseOrders();
    const { po } = addMockPurchaseOrder({ venue: 'Venue X' });
    const event = addMockEvent({ venue: 'Venue Q', startDate: `${TEST_YEAR}-07-01` });
    staffMockEvent(event, ['Person 5']);
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp('/purchase-orders');
    const pay = await screen.findByRole('button', { name: `Merkitse maksetuksi: ${po.number}` });
    await user.click(pay);
    await waitFor(() => expect(db.freelancer.purchaseOrders.find((p) => p.id === po.id)!.status).toBe('PAID'));

    const open = screen.getByRole('button', { name: '+ Uusi ostotilaus' });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Uusi ostotilaus' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Henkilö' }), 'Person 5');
    await user.click(await within(dialog).findByRole('checkbox', { name: /Venue Q/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Luo ostotilaus' }));
    const created = await waitFor(() => {
      const last = db.freelancer.purchaseOrders.at(-1)!;
      expect(last.personId).toBe(person('Person 5').id);
      return last;
    });
    expect(await screen.findByRole('heading', { level: 1, name: created.number })).toBeInTheDocument();
    expect(responses.forbidden()).toEqual([]);
  });
});

describe('accountant sign-in', () => {
  it('dev login as the accountant opens Laskutus', async () => {
    vi.stubEnv('VITE_DEV_LOGIN', 'true');
    const { user } = renderApp('/login');
    await user.type(await screen.findByLabelText('Sähköposti'), ACCOUNTANT_EMAIL);
    await user.click(screen.getByRole('button', { name: 'Kirjaudu' }));
    expect(await laskutusHeading()).toBeInTheDocument();
  });

  it('a remembered partner page after sign-in still lands on Laskutus', async () => {
    vi.stubEnv('VITE_DEV_LOGIN', 'true');
    const { user } = renderApp('/hours');
    await user.type(await screen.findByLabelText('Sähköposti'), ACCOUNTANT_EMAIL);
    await user.click(screen.getByRole('button', { name: 'Kirjaudu' }));
    expect(await laskutusHeading()).toBeInTheDocument();
  });
});
