// TASK-207 (api-contract "Whole-row click in list tables"): a click on a Keikat / Tarjoukset row
// outside its links and controls opens the gig / offer. Synthetic data only (BR-090).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { DESKTOP_QUERY, TABLET_QUERY, WIDE_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { createQueryClient } from '../../queryClient';
import { addMockClient, addMockEvent, TEST_YEAR } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { addMockOffer } from '../../test/offerFixtures';
import { signInMock } from '../../test/renderApp';

const WIDE = { [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true };

function PathProbe() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

function renderAt(path: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <App queryClient={createQueryClient({ retry: false })} />
      <PathProbe />
    </MemoryRouter>,
  );
  return { user, path: () => screen.getByTestId('path').textContent };
}

/** The table cell of `row` under the column header `header`. */
function cellOf(row: HTMLElement, header: string): HTMLElement {
  const table = row.closest('table')!;
  const headers = within(table).getAllByRole('columnheader');
  const index = headers.findIndex((h) => h.textContent?.startsWith(header));
  return row.querySelectorAll('td')[index] as HTMLElement;
}

let open: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  open = vi.spyOn(window, 'open').mockImplementation(() => null);
});
afterEach(() => open.mockRestore());

describe('Keikat list: whole-row click (TASK-207)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    installMatchMedia(WIDE);
  });

  const eventRow = async (venue: string) =>
    (
      await within(await screen.findByRole('table', { name: 'Keikkalista' })).findByRole('link', { name: new RegExp(venue) })
    ).closest('tr')!;

  it('a click on an empty part of the row opens the gig', async () => {
    const event = addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01` });
    const { user, path } = renderAt('/gigs');
    const row = await eventRow('Venue X');
    expect(row).toHaveClass('is-row-link');
    await user.click(cellOf(row, 'Paikka'));
    expect(path()).toBe(`/gigs/${event.id}`);
    await screen.findByRole('heading', { name: /Venue X/ });
  });

  it('the client link opens the client; the seller select and the producer select stay on the list', async () => {
    const client = addMockClient('Client X');
    addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01`, clientId: client.id });
    const { user, path } = renderAt('/gigs');
    const row = await eventRow('Venue X');
    await user.click(within(row).getByRole('combobox', { name: /^Myyjä:/ }));
    await user.click(within(row).getByRole('combobox', { name: /^Tuottaja:/ }));
    expect(path()).toBe('/gigs');
    await user.click(within(row).getByRole('link', { name: 'Client X' }));
    expect(path()).toBe(`/clients/${client.id}`);
  });

  it('Ctrl-click and middle-click open the gig in a new tab', async () => {
    const event = addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01` });
    const { user, path } = renderAt('/gigs');
    const row = await eventRow('Venue X');
    await user.keyboard('{Control>}');
    await user.click(cellOf(row, 'Paikka'));
    await user.keyboard('{/Control}');
    await user.pointer({ keys: '[MouseMiddle]', target: cellOf(row, 'Kokonaishinta') });
    expect(open.mock.calls).toEqual([
      [`/gigs/${event.id}`, '_blank', 'noopener'],
      [`/gigs/${event.id}`, '_blank', 'noopener'],
    ]);
    expect(path()).toBe('/gigs');
  });

  it('deleted view: a row click opens the gig; Restore does not', async () => {
    addMockEvent({ venue: 'Venue Gone', startDate: `${TEST_YEAR}-05-01` }).deletedAt = `${TEST_YEAR}-05-02T10:00:00Z`;
    const other = addMockEvent({ venue: 'Venue Old', startDate: `${TEST_YEAR}-04-01` });
    other.deletedAt = `${TEST_YEAR}-05-02T10:00:00Z`;
    const { user, path } = renderAt('/gigs?view=deleted');
    const list = await screen.findByRole('list', { name: 'Poistetut' });
    const rowOf = async (venue: string) => (await within(list).findByRole('link', { name: new RegExp(venue) })).closest('li')!;
    const gone = await rowOf('Venue Gone');
    expect(gone).toHaveClass('is-row-link');
    await user.click(within(gone).getByRole('button', { name: /^Palauta/ }));
    await screen.findByText(/palautettu/i);
    expect(path()).toBe('/gigs');
    await user.click((await rowOf('Venue Old')).querySelector('.event-date')!);
    expect(path()).toBe(`/gigs/${other.id}`);
  });
});

describe('Tarjoukset list: whole-row click (TASK-207)', () => {
  let clientId: string;
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    db.offers.offers.length = 0;
    clientId = addMockClient('Client X').id;
    installMatchMedia(WIDE);
  });

  const offerRow = async (name: string, table = 'Tarjoukset') =>
    (await within(await screen.findByRole('table', { name: table })).findByRole('link', { name })).closest('tr')!;

  it('a click on an empty part of the row opens the offer', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Offer X', city: 'City X' });
    const { user, path } = renderAt('/offers');
    const row = await offerRow('Offer X');
    expect(row).toHaveClass('is-row-link');
    await user.click(within(row).getByText('Venue X, City X'));
    expect(path()).toBe(`/offers/${offer.id}`);
  });

  it('client link, gig link, selects, convert and row icons keep their own action', async () => {
    const event = addMockEvent({ venue: 'Venue Y', startDate: `${TEST_YEAR}-05-01` });
    const linked = addMockOffer({ clientId, eventName: 'Offer Linked', disposition: 'WON' });
    linked.eventId = event.id;
    addMockOffer({ clientId, eventName: 'Offer Accepted', disposition: 'WON' });
    const { user, path } = renderAt('/offers');

    const accepted = await offerRow('Offer Accepted');
    const disposition = within(accepted).getByRole('combobox', { name: 'Lopputulos: Offer Accepted' });
    await user.click(within(accepted).getByRole('combobox', { name: 'Myyjä: Offer Accepted' }));
    await user.click(disposition);
    await user.click(disposition.closest('.inline-field')!);
    await user.click(within(accepted).getByRole('button', { name: 'Kopioi julkinen linkki: Offer Accepted' }));
    expect(path()).toBe('/offers');
    // Convert and delete open their dialogs instead of the offer.
    await user.click(within(accepted).getByRole('button', { name: 'Muuta keikaksi: Offer Accepted' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Peruuta' }));
    await user.click(within(accepted).getByRole('button', { name: 'Poista tarjous: Offer Accepted' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Peruuta' }));
    expect(path()).toBe('/offers');

    // The offer's gig link opens the gig, not the offer.
    const linkedRow = await offerRow('Offer Linked');
    await user.click(within(linkedRow).getByRole('link', { name: 'Keikka: Offer Linked' }));
    expect(path()).toBe(`/gigs/${event.id}`);
  });

  it('the client link opens the client', async () => {
    addMockOffer({ clientId, eventName: 'Offer X' });
    const { user, path } = renderAt('/offers');
    const row = await offerRow('Offer X');
    await user.click(within(row).getByRole('link', { name: 'Client X' }));
    expect(path()).toBe(`/clients/${clientId}`);
  });

  it('Cmd-click opens the offer in a new tab', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Offer X', city: 'City X' });
    const { user, path } = renderAt('/offers');
    const row = await offerRow('Offer X');
    await user.keyboard('{Meta>}');
    await user.click(within(row).getByText('Venue X, City X'));
    await user.keyboard('{/Meta}');
    expect(open).toHaveBeenCalledWith(`/offers/${offer.id}`, '_blank', 'noopener');
    expect(path()).toBe('/offers');
  });

  it('deleted view: a row click opens the offer; Restore does not', async () => {
    addMockOffer({ clientId, eventName: 'Offer Gone' }).deletedAt = `${TEST_YEAR}-01-02T10:00:00Z`;
    const other = addMockOffer({ clientId, eventName: 'Offer Old' });
    other.deletedAt = `${TEST_YEAR}-01-02T10:00:00Z`;
    const { user, path } = renderAt('/offers?view=deleted');
    const gone = await offerRow('Offer Gone', 'Poistetut');
    expect(gone).toHaveClass('is-row-link');
    await user.click(within(gone).getByRole('button', { name: 'Palauta: Offer Gone' }));
    await screen.findByRole('link', { name: 'Offer Gone' }, { timeout: 2000 });
    expect(path()).toBe('/offers');
    const old = await offerRow('Offer Old', 'Poistetut');
    await user.click(within(old).getByText('Client X'));
    expect(path()).toBe(`/offers/${other.id}`);
  });
});
