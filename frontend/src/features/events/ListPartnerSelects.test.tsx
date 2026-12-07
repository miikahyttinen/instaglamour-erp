// TASK-206 (api-contract "Seller / producer editable in list tables"): the Myyjä / Tuottaja cells of
// the Keikat list and the Myyjä cell of the Tarjoukset list are inline partner selects. Synthetic
// data only (BR-090).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import type { EventDetail } from '../../api/types';
import { DESKTOP_QUERY, TABLET_QUERY, WIDE_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { createQueryClient } from '../../queryClient';
import { addMockClient, addMockEvent, partnerA, partnerB, TEST_YEAR } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { addMockOffer } from '../../test/offerFixtures';
import { signInMock } from '../../test/renderApp';
import { eventKeys } from './queries';

const WIDE = { [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true };

function PathProbe() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

function renderAt(path: string) {
  const queryClient = createQueryClient({ retry: false });
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <App queryClient={queryClient} />
      <PathProbe />
    </MemoryRouter>,
  );
  return { user, queryClient, path: () => screen.getByTestId('path').textContent };
}

/** Collects the bodies of PATCH requests to `pathPrefix…`. */
function patchBodies(pathPrefix: string) {
  const bodies: unknown[] = [];
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'PATCH' && new URL(request.url).pathname.startsWith(pathPrefix)) {
      void request.clone().json().then((b) => bodies.push(b));
    }
  });
  return bodies;
}

afterEach(() => server.events.removeAllListeners());

const eventTable = () => screen.getByRole('table', { name: 'Keikkalista' });
const eventRow = async (venue: string) =>
  (
    await within(await screen.findByRole('table', { name: 'Keikkalista' })).findByRole('link', { name: new RegExp(venue) })
  ).closest('tr')!;
const producerTable = () => screen.getByRole('table', { name: 'Tuottajat' });
const producerRow = (name: string) =>
  within(producerTable()).getByRole('rowheader', { name }).closest('tr')!;
const rowCounts = (row: HTMLElement) => within(row).getAllByRole('cell').map((c) => c.textContent);

describe('Keikat list: seller / producer selects (TASK-206)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    installMatchMedia(WIDE);
  });

  it('changes the producer in the row: one PATCH, saved state, producer counts and the event cache follow', async () => {
    const event = addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01`, producerId: partnerA().id });
    const bodies = patchBodies('/api/events/');
    const { user, queryClient, path } = renderAt('/gigs');
    const row = await eventRow('Venue X');
    const producer = within(row).getByRole('combobox', { name: 'Tuottaja: Template A · Venue X' });
    expect(producer).toHaveDisplayValue('Partner A');
    // Options = active PARTNER-role users (no accountant).
    expect(within(producer).getAllByRole('option').map((o) => o.textContent)).toEqual(['Partner A', 'Partner B', 'Partner C']);
    await waitFor(() => expect(rowCounts(producerRow('Partner A'))).toEqual(['0', '1', '0', '0', '1']));

    await user.click(producer);
    await user.selectOptions(producer, 'Partner B');
    expect(path()).toBe('/gigs');
    await waitFor(() => expect(producer.closest('.inline-field')).toHaveClass('is-saved'));
    expect(producer.closest('.inline-field')).toHaveClass('partner-select', 'partner-badge-green');
    expect(bodies).toEqual([{ producerId: partnerB().id }]);
    expect(db.events.events.find((e) => e.id === event.id)!.producerId).toBe(partnerB().id);

    // yearSummary refetched: the producer counts row moved from A to B.
    await waitFor(() => expect(rowCounts(producerRow('Partner B'))).toEqual(['0', '1', '0', '0', '1']));
    expect(rowCounts(producerRow('Partner A'))).toEqual(['0', '0', '0', '0', '0']);
    // The event page cache has the new producer.
    expect(queryClient.getQueryData<EventDetail>(eventKeys.detail(event.id))?.producerId).toBe(partnerB().id);
    // Still on the list (the select is not a link).
    expect(path()).toBe('/gigs');
  });

  it('changes the seller; BR-027 moved lines are named in a notice; filter and sort use the saved value', async () => {
    addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01`, sellerId: partnerA().id });
    addMockEvent({ venue: 'Venue Y', startDate: `${TEST_YEAR}-06-01`, sellerId: partnerA().id });
    const { user } = renderAt(`/gigs?f.seller=${partnerA().id}`);
    const row = await eventRow('Venue X');
    await user.selectOptions(within(row).getByRole('combobox', { name: /^Myyjä:/ }), 'Partner C');

    const notice = await screen.findByText('Template A · Venue X: muutokset tallennettu.');
    const box = notice.closest('.notice') as HTMLElement;
    expect(box).toHaveAttribute('role', 'status');
    expect(within(box).getByText('Rivit siirtyivät uudelle henkilölle:')).toBeInTheDocument();
    expect(within(box).getByRole('listitem')).toHaveTextContent('Myynti: Partner A → Partner C');
    // The seller filter (Partner A) now hides the changed event (saved value).
    await waitFor(() => expect(within(eventTable()).queryByRole('link', { name: /Venue X/ })).toBeNull());
    expect(within(eventTable()).getByRole('link', { name: /Venue Y/ })).toBeInTheDocument();

    await user.click(within(box).getByRole('button', { name: 'Piilota' }));
    expect(screen.queryByText('Template A · Venue X: muutokset tallennettu.')).toBeNull();
  });

  it('shows a failed save in the cell (error state) and keeps the list as it was', async () => {
    const event = addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01` });
    server.use(
      http.patch('/api/events/:id', () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'x', fields: { sellerId: 'UNKNOWN_REFERENCE' } } },
          { status: 400 },
        ),
      ),
    );
    const { user } = renderAt('/gigs');
    const row = await eventRow('Venue X');
    const seller = within(row).getByRole('combobox', { name: /^Myyjä:/ });
    await user.selectOptions(seller, 'Partner B');
    await waitFor(() => expect(seller.closest('.inline-field')).toHaveClass('is-error'));
    expect(seller).toHaveAttribute('aria-invalid', 'true');
    expect(within(row).getByText('Valittua tietoa ei ole olemassa.')).toBeInTheDocument();
    expect(db.events.events.find((e) => e.id === event.id)!.sellerId).toBe(partnerA().id);
    expect(screen.queryByText(/muutokset tallennettu/)).toBeNull();
  });

  it('deleted view: no selects (read-only)', async () => {
    addMockEvent({ venue: 'Venue Gone', startDate: `${TEST_YEAR}-05-01` }).deletedAt = `${TEST_YEAR}-05-02T10:00:00Z`;
    renderAt('/gigs?view=deleted');
    const list = await screen.findByRole('list', { name: 'Poistetut' });
    await within(list).findByRole('link', { name: /Venue Gone/ });
    expect(screen.queryAllByRole('combobox', { name: /^(Myyjä|Tuottaja)/ })).toEqual([]);
    expect(within(list).queryAllByRole('combobox')).toEqual([]);
  });

  it('producer counts: no visible caption; the table keeps its name and header row', async () => {
    addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01` });
    renderAt('/gigs');
    await eventRow('Venue X');
    const table = producerTable();
    expect(table.querySelector('caption')).toBeNull();
    expect(table).toHaveAttribute('aria-label', 'Tuottajat');
    expect(screen.queryByText('Tuottajat', { selector: 'caption, .table-caption' })).toBeNull();
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Tuottaja',
      'Q1',
      'Q2',
      'Q3',
      'Q4',
      'Yhteensä',
    ]);
  });
});

describe('Tarjoukset list: seller select (TASK-206)', () => {
  let clientId: string;
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR - 10;
    db.offers.offers.length = 0;
    clientId = addMockClient('Client X').id;
    installMatchMedia(WIDE);
  });

  const offerRow = async (name: string, table = 'Tarjoukset') =>
    (await within(await screen.findByRole('table', { name: table })).findByRole('link', { name })).closest('tr')!;

  it('changes the seller in the row with one offer PATCH; the offer stays on the list page', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Offer X', sellerId: partnerA().id });
    const bodies = patchBodies('/api/offers/');
    const { user, path } = renderAt('/offers');
    const row = await offerRow('Offer X');
    const seller = within(row).getByRole('combobox', { name: 'Myyjä: Offer X' });
    expect(seller.closest('.inline-field')).toHaveClass('partner-select', 'partner-badge-blue');
    await user.click(seller);
    await user.selectOptions(seller, 'Partner B');
    await waitFor(() => expect(seller.closest('.inline-field')).toHaveClass('is-saved'));
    expect(seller.closest('.inline-field')).toHaveClass('partner-badge-green');
    expect(bodies).toEqual([{ sellerId: partnerB().id }]);
    expect(db.offers.offers.find((o) => o.id === offer.id)!.sellerId).toBe(partnerB().id);
    expect(path()).toBe('/offers');
  });

  it('error state in the cell', async () => {
    addMockOffer({ clientId, eventName: 'Offer X', sellerId: partnerA().id });
    server.use(
      http.patch('/api/offers/:id', () => HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 })),
    );
    const { user } = renderAt('/offers');
    const row = await offerRow('Offer X');
    const seller = within(row).getByRole('combobox', { name: 'Myyjä: Offer X' });
    await user.selectOptions(seller, 'Partner C');
    await waitFor(() => expect(seller.closest('.inline-field')).toHaveClass('is-error'));
    expect(within(row).getByText('Tietoa ei löytynyt.')).toBeInTheDocument();
  });

  it('deleted offers: no seller select', async () => {
    addMockOffer({ clientId, eventName: 'Offer Gone' }).deletedAt = `${TEST_YEAR - 10}-01-02T10:00:00Z`;
    renderAt('/offers?view=deleted');
    const row = await offerRow('Offer Gone', 'Poistetut');
    expect(screen.queryAllByRole('combobox', { name: /^Myyjä/ })).toEqual([]);
    expect(within(row).queryAllByRole('combobox')).toEqual([]);
  });
});
