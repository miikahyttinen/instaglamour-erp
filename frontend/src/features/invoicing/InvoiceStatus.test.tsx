// Invoice status on the Laskutus page (api-contract "Accountant role" → "Invoice status on the
// Laskutus page", TASK-204): the gig page's Lähettämättä ⇄ Lähetetty select on every row.
import { screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DESKTOP_QUERY, TABLET_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { addInvoiceRow, type MockEvent } from '../../mocks/eventStore';
import { server } from '../../mocks/server';
import { addMockEvent, partnerA } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { renderApp, signInMock } from '../../test/renderApp';

const table = () => screen.getByRole('table', { name: 'Laskurivit' });
const bodyRows = () => within(table()).getAllByRole('row').filter((r) => r.closest('tbody'));
const rowTexts = () => bodyRows().map((r) => within(r).getByText(/^(Ennakko|Lasku|Loppulasku)$/).textContent);

function addRow(event: MockEvent, description: string, status: 'NOT_SENT' | 'SENT' = 'NOT_SENT') {
  return addInvoiceRow(db.events, event, { description, amountCents: 10000, status }, partnerA().id);
}

describe('invoice status on Laskutus (TASK-204)', () => {
  let event: MockEvent;
  beforeEach(() => {
    signInMock();
    db.events.invoiceRows.length = 0;
    event = addMockEvent({ startDate: '2030-03-01', lineupName: 'Band One' });
  });
  afterEach(() => {
    server.events.removeAllListeners();
  });

  it('PATCHes { status }, shows the new tone at once and the row moves after the refetch', async () => {
    addRow(event, 'Ennakko');
    addRow(event, 'Lasku'); // newer: listed first
    const bodies: unknown[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'PATCH') void request.clone().json().then((b: unknown) => bodies.push(b));
    });
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp('/invoicing');
    await screen.findByRole('table', { name: 'Laskurivit' });
    expect(rowTexts()).toEqual(['Lasku', 'Ennakko']);

    const status = screen.getByRole('combobox', { name: 'Tila: Lasku · 1.3.2030 Band One' });
    expect(within(status).getAllByRole('option').map((o) => o.textContent)).toEqual(['Lähettämättä', 'Lähetetty']);
    await user.selectOptions(status, 'Lähetetty');
    await waitFor(() => expect(status.closest('.invoice-row-status')).toHaveClass('tone-ok'));
    expect(bodies).toEqual([{ status: 'SENT' }]);
    // API order: not sent first, then sent.
    await waitFor(() => expect(rowTexts()).toEqual(['Ennakko', 'Lasku']));
    expect(db.events.invoiceRows.find((r) => r.description === 'Lasku')!.status).toBe('SENT');

    // And back.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tila: Lasku · 1.3.2030 Band One' }), 'Lähettämättä');
    await waitFor(() => expect(rowTexts()).toEqual(['Lasku', 'Ennakko']));
  });

  it('shows the saving state while pending and the error text when saving fails', async () => {
    addRow(event, 'Lasku');
    server.use(
      http.patch('/api/invoice-rows/:id', async () => {
        await delay(50);
        return HttpResponse.json({ error: { code: 'FORBIDDEN', message: 'No' } }, { status: 403 });
      }),
    );
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp('/invoicing');
    const status = await screen.findByRole('combobox', { name: /^Tila: Lasku/ });
    await user.selectOptions(status, 'Lähetetty');
    expect(status.closest('.inline-field')).toHaveClass('is-saving');
    expect(await screen.findByText('Sinulla ei ole oikeutta tähän toimintoon.')).toHaveClass('field-error');
    expect(status).toHaveAttribute('aria-invalid', 'true');
    expect(db.events.invoiceRows[0]!.status).toBe('NOT_SENT');
  });

  it("updates the gig page's cached data (the gig shows the new status at once)", async () => {
    addRow(event, 'Ennakko');
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    const { user } = renderApp(`/gigs/${event.id}`);
    expect(await screen.findByRole('combobox', { name: 'Tila: Ennakko' })).toHaveValue('NOT_SENT');
    const nav = screen.getByRole('navigation', { name: 'Päävalikko' });
    await user.click(within(nav).getByRole('link', { name: 'Laskutus' }));
    await user.selectOptions(await screen.findByRole('combobox', { name: /^Tila: Ennakko/ }), 'Lähetetty');
    await waitFor(() => expect(db.events.invoiceRows[0]!.status).toBe('SENT'));
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^Tila: Ennakko/ })).toHaveValue('SENT'));

    await user.click(screen.getByRole('link', { name: /Band One/ }));
    await screen.findByRole('heading', { level: 1, name: /Band One/ });
    expect(screen.getByRole('combobox', { name: 'Tila: Ennakko' })).toHaveValue('SENT');
  });

  it('works on phone rows (the select is the row’s main item)', async () => {
    addRow(event, 'Lasku');
    const { user } = renderApp('/invoicing'); // no matchMedia = phone
    await screen.findByRole('table', { name: 'Laskurivit' });
    const status = screen.getByRole('combobox', { name: /^Tila: Lasku/ });
    expect(status.closest('td')).toHaveClass('cell-main', 'inv-col-status');
    await user.selectOptions(status, 'Lähetetty');
    await waitFor(() => expect(db.events.invoiceRows[0]!.status).toBe('SENT'));
  });

  it('is labelled in English', async () => {
    addRow(event, 'Lasku');
    db.partners[0]!.language = 'en';
    renderApp('/invoicing');
    const status = await screen.findByRole('combobox', { name: 'Status: Lasku · 1 Mar 2030 Band One' });
    expect(within(status).getAllByRole('option').map((o) => o.textContent)).toEqual(['Not sent', 'Sent']);
  });
});
