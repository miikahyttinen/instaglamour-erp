// Hot days in the UI (contract "Hot days", owner request 2026-12-08; TASK-217). Synthetic data only.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DESKTOP_QUERY, TABLET_QUERY, WIDE_QUERY } from '../../lib/useMediaQuery';
import { server } from '../../mocks/server';
import { addMockClient, addMockEvent, TEST_YEAR } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { addMockOffer } from '../../test/offerFixtures';
import { renderApp, signInMock } from '../../test/renderApp';
import { refreshAfterOfferChange } from '../offers/queries';
import { isFullDate } from './queries';

const HOT = `${TEST_YEAR}-06-13`;
const OTHER = `${TEST_YEAR}-06-14`;
const flames = () => screen.queryAllByRole('img', { name: /^Kuuma päivä: / });

/** Every GET /api/hot-days the app sends, as "from..to". */
function recordHotDayRequests() {
  const seen: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    if (url.pathname === '/api/hot-days') seen.push(`${url.searchParams.get('from')}..${url.searchParams.get('to')}`);
  };
  server.events.on('request:start', listener);
  return { seen, stop: () => server.events.removeListener('request:start', listener) };
}

describe('hot days', () => {
  let clientId: string;
  let requests: ReturnType<typeof recordHotDayRequests>;
  const offersOn = (date: string, n: number) =>
    Array.from({ length: n }, (_, i) => addMockOffer({ clientId, eventDate: date, eventName: `Event ${i + 1}` }));

  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    clientId = addMockClient('Client X').id;
    requests = recordHotDayRequests();
  });
  afterEach(() => requests.stop());

  describe('Keikat list', () => {
    it('desktop: 🔥 after the date of a gig on a hot day, with the count as tooltip and name; one request per year', async () => {
      installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
      offersOn(HOT, 3);
      offersOn(OTHER, 2);
      addMockEvent({ startDate: HOT, venue: 'Venue Hot' });
      addMockEvent({ startDate: OTHER, venue: 'Venue Cold' });
      // Multi-day gig: only the start date counts.
      addMockEvent({ startDate: `${TEST_YEAR}-06-12`, endDate: HOT, venue: 'Venue Range' });

      renderApp('/gigs');
      const table = await screen.findByRole('table', { name: 'Keikkalista' });
      const row = (venue: string) => within(table).getByText(venue).closest('tr')!;
      const flame = await within(row('Venue Hot')).findByRole('img', { name: 'Kuuma päivä: 3 tarjousta' });
      expect(flame).toHaveAttribute('title', 'Kuuma päivä: 3 tarjousta');
      expect(flame).toHaveTextContent('🔥');
      // In the date cell, after the date.
      expect(flame.closest('td')).toHaveClass('event-col-date');
      expect(flame.closest('td')!.textContent).toMatch(/^13\.6\.2030🔥$/);
      expect(within(row('Venue Cold')).queryByRole('img')).toBeNull();
      expect(within(row('Venue Range')).queryByRole('img', { name: /Kuuma/ })).toBeNull();
      expect(flames()).toHaveLength(1);
      expect(requests.seen).toEqual([`${TEST_YEAR}-01-01..${TEST_YEAR}-12-31`]);
    });

    it('phone rows show the 🔥 too', async () => {
      offersOn(HOT, 4);
      addMockEvent({ startDate: HOT, venue: 'Venue Hot' });
      renderApp('/gigs');
      expect(await screen.findByRole('img', { name: 'Kuuma päivä: 4 tarjousta' })).toBeInTheDocument();
    });

    it('deleted view shows the 🔥 without a new request', async () => {
      offersOn(HOT, 3);
      const deleted = addMockEvent({ startDate: HOT, venue: 'Venue Deleted' });
      deleted.deletedAt = new Date().toISOString();
      addMockEvent({ startDate: OTHER, venue: 'Venue Cold' });
      const { user } = renderApp('/gigs');
      await screen.findByText('Venue Cold');
      await user.click(screen.getByRole('button', { name: 'Poistetut' }));
      const list = await screen.findByRole('list', { name: 'Poistetut' });
      expect(await within(list).findByRole('img', { name: 'Kuuma päivä: 3 tarjousta' })).toBeInTheDocument();
      expect(requests.seen).toHaveLength(1);
    });

    it('English label', async () => {
      signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
      offersOn(HOT, 3);
      addMockEvent({ startDate: HOT });
      renderApp('/gigs');
      const flame = await screen.findByRole('img', { name: 'Hot day: 3 offers' });
      expect(flame).toHaveAttribute('title', 'Hot day: 3 offers');
    });

    it('refreshes after an offer change; nothing shown when the request fails', async () => {
      offersOn(HOT, 2);
      addMockEvent({ startDate: HOT, venue: 'Venue Hot' });
      const { queryClient } = renderApp('/gigs');
      await screen.findByText('Venue Hot');
      await waitFor(() => expect(requests.seen).toHaveLength(1));
      expect(flames()).toHaveLength(0);

      const third = addMockOffer({ clientId, eventDate: HOT });
      await act(() => refreshAfterOfferChange(queryClient, null, third.id));
      expect(await screen.findByRole('img', { name: 'Kuuma päivä: 3 tarjousta' })).toBeInTheDocument();
      expect(requests.seen).toHaveLength(2);

      // Deleting it makes the day cold again.
      third.deletedAt = new Date().toISOString();
      await act(() => refreshAfterOfferChange(queryClient, null, third.id));
      await waitFor(() => expect(flames()).toHaveLength(0));
    });

    it('a failing request shows no 🔥 and the list still works', async () => {
      server.use(http.get('/api/hot-days', () => HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 })));
      offersOn(HOT, 3);
      addMockEvent({ startDate: HOT, venue: 'Venue Hot' });
      renderApp('/gigs');
      expect(await screen.findByText('Venue Hot')).toBeInTheDocument();
      await waitFor(() => expect(requests.seen.length).toBeGreaterThan(0));
      expect(flames()).toHaveLength(0);
    });
  });

  describe('forms', () => {
    const badge = () => screen.queryByText('Kuuma päivä 🔥');

    it('new offer: badge with the offer count for a hot date, gone for another date', async () => {
      offersOn(HOT, 3);
      renderApp('/offers/new');
      const date = await screen.findByLabelText('Tapahtumapäivä');
      expect(badge()).toBeNull();
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(screen.getByText('3 tarjousta')).toBeInTheDocument();
      expect(requests.seen).toEqual([`${HOT}..${HOT}`]);

      fireEvent.change(date, { target: { value: OTHER } });
      await waitFor(() => expect(requests.seen).toContain(`${OTHER}..${OTHER}`));
      await waitFor(() => expect(badge()).toBeNull());
      expect(screen.queryByText('3 tarjousta')).toBeNull();

      // Back to the hot date: shown again (cached).
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
    });

    it('new gig: badge next to the start date; English texts', async () => {
      signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
      offersOn(HOT, 5);
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Start date');
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Hot day 🔥')).toBeInTheDocument();
      expect(screen.getByText('5 offers')).toBeInTheDocument();
      // Same field: the badge is inside the start date's .field.
      expect(screen.getByText('Hot day 🔥').closest('.field')).toBe(date.closest('.field'));
      fireEvent.change(date, { target: { value: '' } });
      await waitFor(() => expect(screen.queryByText('Hot day 🔥')).toBeNull());
    });

    it('nothing while loading or on error', async () => {
      offersOn(HOT, 3);
      server.use(
        http.get('/api/hot-days', async ({ request }) => {
          const from = new URL(request.url).searchParams.get('from');
          if (from === OTHER) return HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 });
          await delay(150);
          return HttpResponse.json([{ date: HOT, offerCount: 3 }]);
        }),
      );
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Alkupäivä');
      fireEvent.change(date, { target: { value: HOT } });
      await waitFor(() => expect(requests.seen).toHaveLength(1));
      expect(badge()).toBeNull(); // loading
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      fireEvent.change(date, { target: { value: OTHER } });
      await waitFor(() => expect(requests.seen).toContain(`${OTHER}..${OTHER}`));
      await waitFor(() => expect(badge()).toBeNull()); // error
    });

    it('convert dialog: badge for the prefilled start date', async () => {
      const [offer] = offersOn(HOT, 3).map((o) => {
        o.disposition = 'WON';
        return o;
      });
      const { user } = renderApp(`/offers/${offer!.id}`);
      await user.click(await screen.findByRole('button', { name: /^Muuta keikaksi:/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Muuta keikaksi' });
      expect(await within(dialog).findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(within(dialog).getByText('3 tarjousta')).toBeInTheDocument();
      fireEvent.change(within(dialog).getByLabelText('Alkupäivä'), { target: { value: OTHER } });
      await waitFor(() => expect(within(dialog).queryByText('Kuuma päivä 🔥')).toBeNull());
    });
  });

  it('skips incomplete dates from a date input', () => {
    expect(isFullDate('')).toBe(false);
    expect(isFullDate('0002-06-13')).toBe(false);
    expect(isFullDate('2030-06-13')).toBe(true);
  });
});
