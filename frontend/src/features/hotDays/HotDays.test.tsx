// Hot days in the UI (contract "Hot days count gigs, not offers", 2026-12-09; TASK-219).
// Synthetic data only.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { invalidateYearData } from '../../api/cache';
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
const YEAR = `events:${TEST_YEAR}-01-01..${TEST_YEAR}-12-31`;
const flames = () => screen.queryAllByRole('img', { name: /^(Kuuma päivä|Hot day): / });

/** Every GET /api/hot-days the app sends, as "kind:from..to" (kind as sent; none = "-"). */
function recordHotDayRequests() {
  const seen: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    if (url.pathname !== '/api/hot-days') return;
    const p = url.searchParams;
    seen.push(`${p.get('kind') ?? '-'}:${p.get('from')}..${p.get('to')}`);
  };
  server.events.on('request:start', listener);
  return { seen, stop: () => server.events.removeListener('request:start', listener) };
}

describe('hot days', () => {
  let clientId: string;
  let requests: ReturnType<typeof recordHotDayRequests>;
  const offersOn = (date: string, n: number) =>
    Array.from({ length: n }, (_, i) => addMockOffer({ clientId, eventDate: date, eventName: `Event ${i + 1}` }));
  /** `n` sold gigs starting on `date`, venues "<prefix> 1…n". */
  const gigsOn = (date: string, n: number, prefix = 'Venue Hot') =>
    Array.from({ length: n }, (_, i) => addMockEvent({ startDate: date, venue: `${prefix} ${i + 1}` }));

  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    clientId = addMockClient('Client X').id;
    requests = recordHotDayRequests();
  });
  afterEach(() => requests.stop());

  describe('Keikat list', () => {
    it('desktop: 🔥 after the date of gigs on a day with 3 sold gigs; gig count as tooltip and name; one request', async () => {
      installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
      gigsOn(HOT, 3);
      gigsOn(OTHER, 2, 'Venue Cold');
      // Offers do not count: 3 offers on OTHER keep it cold.
      offersOn(OTHER, 3);
      // Multi-day gig: only the start date counts.
      addMockEvent({ startDate: `${TEST_YEAR}-06-12`, endDate: HOT, venue: 'Venue Range' });

      renderApp('/gigs');
      const table = await screen.findByRole('table', { name: 'Keikkalista' });
      const row = (venue: string) => within(table).getByText(venue).closest('tr')!;
      const flame = await within(row('Venue Hot 1')).findByRole('img', { name: 'Kuuma päivä: 3 keikkaa' });
      expect(flame).toHaveAttribute('title', 'Kuuma päivä: 3 keikkaa');
      expect(flame).toHaveTextContent('🔥');
      // In the date cell, after the date.
      expect(flame.closest('td')).toHaveClass('event-col-date');
      expect(flame.closest('td')!.textContent).toMatch(/^13\.6\.2030🔥$/);
      expect(within(row('Venue Cold 1')).queryByRole('img')).toBeNull();
      expect(within(row('Venue Range')).queryByRole('img', { name: /Kuuma/ })).toBeNull();
      expect(flames()).toHaveLength(3);
      expect(requests.seen).toEqual([YEAR]);
    });

    it('cancelled and deleted gigs do not count (2 sold + 1 cancelled + 1 deleted → none)', async () => {
      const [, , cancelled, deleted] = gigsOn(HOT, 4);
      cancelled!.status = 'CANCELLED';
      deleted!.deletedAt = new Date().toISOString();
      renderApp('/gigs');
      await screen.findAllByText('Venue Hot 1');
      await waitFor(() => expect(requests.seen).toEqual([YEAR]));
      expect(flames()).toHaveLength(0);
    });

    it('phone rows show the 🔥 too', async () => {
      gigsOn(HOT, 4);
      renderApp('/gigs');
      expect(await screen.findAllByRole('img', { name: 'Kuuma päivä: 4 keikkaa' })).toHaveLength(4);
    });

    it('deleted view shows the 🔥 for a deleted gig on a hot day, without a new request', async () => {
      gigsOn(HOT, 3);
      const deleted = addMockEvent({ startDate: HOT, venue: 'Venue Deleted' });
      deleted.deletedAt = new Date().toISOString();
      const { user } = renderApp('/gigs');
      await screen.findAllByText('Venue Hot 1');
      await user.click(screen.getByRole('button', { name: 'Poistetut' }));
      const list = await screen.findByRole('list', { name: 'Poistetut' });
      expect(await within(list).findByRole('img', { name: 'Kuuma päivä: 3 keikkaa' })).toBeInTheDocument();
      expect(requests.seen).toEqual([YEAR]);
    });

    it('English label', async () => {
      signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
      gigsOn(HOT, 3);
      renderApp('/gigs');
      const [flame] = await screen.findAllByRole('img', { name: 'Hot day: 3 gigs' });
      expect(flame).toHaveAttribute('title', 'Hot day: 3 gigs');
    });

    it('refreshes after a gig change (incl. convert), not after an offer change', async () => {
      gigsOn(HOT, 2);
      const { queryClient } = renderApp('/gigs');
      await screen.findAllByText('Venue Hot 1');
      await waitFor(() => expect(requests.seen).toEqual([YEAR]));
      expect(flames()).toHaveLength(0);

      // Offer changes leave the gig hot days alone.
      const offer = addMockOffer({ clientId, eventDate: HOT });
      await act(() => refreshAfterOfferChange(queryClient, null, offer.id));
      expect(requests.seen).toEqual([YEAR]);

      // Every gig mutation (create / move / cancel / uncancel / delete / restore) and offer convert
      // ends in invalidateYearData('events').
      const third = addMockEvent({ startDate: HOT, venue: 'Venue Hot 3' });
      await act(() => invalidateYearData(queryClient, 'events'));
      expect(await screen.findAllByRole('img', { name: 'Kuuma päivä: 3 keikkaa' })).toHaveLength(3);
      expect(requests.seen).toEqual([YEAR, YEAR]);

      // Cancelling it makes the day cold again.
      third.status = 'CANCELLED';
      await act(() => invalidateYearData(queryClient, 'events'));
      await waitFor(() => expect(flames()).toHaveLength(0));
    });

    it('a failing request shows no 🔥 and the list still works', async () => {
      server.use(http.get('/api/hot-days', () => HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 })));
      gigsOn(HOT, 3);
      renderApp('/gigs');
      expect((await screen.findAllByText('Venue Hot 1')).length).toBeGreaterThan(0);
      await waitFor(() => expect(requests.seen.length).toBeGreaterThan(0));
      expect(flames()).toHaveLength(0);
    });
  });

  describe('Tarjoukset list (TASK-219: no 🔥)', () => {
    it('no 🔥 and no hot-days request, even with 3 offers and 3 gigs on a date (desktop and deleted view)', async () => {
      installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
      offersOn(HOT, 3);
      gigsOn(HOT, 3);
      const deleted = addMockOffer({ clientId, eventDate: HOT, eventName: 'Event Deleted' });
      deleted.deletedAt = new Date().toISOString();
      const { user } = renderApp('/offers');
      const table = await screen.findByRole('table', { name: 'Tarjoukset' });
      const cell = within(table).getAllByText('Event 1')[0]!.closest('tr')!.querySelector('td.offer-col-event-date')!;
      expect(cell.textContent).toBe('13.6.2030');
      expect(flames()).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Poistetut' }));
      const deletedTable = await screen.findByRole('table', { name: 'Poistetut' });
      expect(await within(deletedTable).findByText('Event Deleted')).toBeInTheDocument();
      expect(flames()).toHaveLength(0);
      expect(requests.seen).toEqual([]);
    });

    it('phone rows: no 🔥', async () => {
      offersOn(HOT, 3);
      gigsOn(HOT, 3);
      renderApp('/offers');
      const table = await screen.findByRole('table', { name: 'Tarjoukset' });
      expect(within(table).getAllByText('Event 1').length).toBeGreaterThan(0);
      expect(flames()).toHaveLength(0);
      expect(requests.seen).toEqual([]);
    });
  });

  describe('forms', () => {
    const badge = () => screen.queryByText('Kuuma päivä 🔥');

    it('new offer: offer rule (kind=offers), "N tarjousta"; gigs do not count', async () => {
      offersOn(HOT, 3);
      gigsOn(OTHER, 3);
      const { queryClient } = renderApp('/offers/new');
      const date = await screen.findByLabelText('Tapahtumapäivä');
      expect(badge()).toBeNull();
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(screen.getByText('3 tarjousta')).toBeInTheDocument();
      expect(requests.seen).toEqual([`offers:${HOT}..${HOT}`]);

      // 3 gigs but no offers: not hot on the offer form.
      fireEvent.change(date, { target: { value: OTHER } });
      await waitFor(() => expect(requests.seen).toContain(`offers:${OTHER}..${OTHER}`));
      await waitFor(() => expect(badge()).toBeNull());
      expect(screen.queryByText('3 tarjousta')).toBeNull();

      // Back to the hot date: shown again (cached).
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(requests.seen).toHaveLength(2);

      // Offer changes refresh the offer kind; gig changes do not.
      await act(() => invalidateYearData(queryClient, 'events'));
      expect(requests.seen).toHaveLength(2);
      await act(() => refreshAfterOfferChange(queryClient, null, 'x'));
      await waitFor(() => expect(requests.seen).toHaveLength(3));
      expect(requests.seen[2]).toBe(`offers:${HOT}..${HOT}`);
    });

    it('new gig: gig rule (kind=events), "N gigs" next to the start date; offers do not count; English', async () => {
      signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
      gigsOn(HOT, 5);
      offersOn(OTHER, 3);
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Start date');
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Hot day 🔥')).toBeInTheDocument();
      expect(screen.getByText('5 gigs')).toBeInTheDocument();
      expect(requests.seen).toEqual([`events:${HOT}..${HOT}`]);
      // Same field: the badge is inside the start date's .field.
      expect(screen.getByText('Hot day 🔥').closest('.field')).toBe(date.closest('.field'));
      fireEvent.change(date, { target: { value: OTHER } });
      await waitFor(() => expect(requests.seen).toContain(`events:${OTHER}..${OTHER}`));
      await waitFor(() => expect(screen.queryByText('Hot day 🔥')).toBeNull());
      fireEvent.change(date, { target: { value: '' } });
      expect(screen.queryByText('Hot day 🔥')).toBeNull();
    });

    it('new gig: 2 sold + 1 cancelled → no badge', async () => {
      const [, , cancelled] = gigsOn(HOT, 3);
      cancelled!.status = 'CANCELLED';
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Alkupäivä');
      fireEvent.change(date, { target: { value: HOT } });
      await waitFor(() => expect(requests.seen).toEqual([`events:${HOT}..${HOT}`]));
      // Let the response land.
      await act(() => delay(50));
      expect(badge()).toBeNull();
    });

    it('nothing while loading or on error', async () => {
      server.use(
        http.get('/api/hot-days', async ({ request }) => {
          const from = new URL(request.url).searchParams.get('from');
          if (from === OTHER) return HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 });
          await delay(150);
          return HttpResponse.json([{ date: HOT, eventCount: 3, source: 'AUTO' }]);
        }),
      );
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Alkupäivä');
      fireEvent.change(date, { target: { value: HOT } });
      await waitFor(() => expect(requests.seen).toHaveLength(1));
      expect(badge()).toBeNull(); // loading
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(screen.getByText('3 keikkaa')).toBeInTheDocument();
      fireEvent.change(date, { target: { value: OTHER } });
      await waitFor(() => expect(requests.seen).toContain(`events:${OTHER}..${OTHER}`));
      await waitFor(() => expect(badge()).toBeNull()); // error
    });

    it('convert dialog: gig rule for the prefilled start date', async () => {
      const [offer] = offersOn(HOT, 3).map((o) => {
        o.disposition = 'WON';
        return o;
      });
      // 3 offers on HOT do not make it hot here; 3 gigs on OTHER do.
      gigsOn(OTHER, 3);
      const { user } = renderApp(`/offers/${offer!.id}`);
      await user.click(await screen.findByRole('button', { name: /^Muuta keikaksi:/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Muuta keikaksi' });
      await waitFor(() => expect(requests.seen).toContain(`events:${HOT}..${HOT}`));
      await act(() => delay(50));
      expect(within(dialog).queryByText('Kuuma päivä 🔥')).toBeNull();
      fireEvent.change(within(dialog).getByLabelText('Alkupäivä'), { target: { value: OTHER } });
      expect(await within(dialog).findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(within(dialog).getByText('3 keikkaa')).toBeInTheDocument();
    });
  });

  describe('special hot offer dates (TASK-221)', () => {
    // TEST_YEAR 2030: juhannus 21.6. / 22.6.; 6.12. is a Friday → 5.12. special. 2031: 6.12. Saturday.
    const FRI = `${TEST_YEAR}-06-21`;
    const SAT = `${TEST_YEAR}-06-22`;
    const EVE = `${TEST_YEAR}-12-05`;
    const NOT_EVE = `${TEST_YEAR + 1}-12-05`;
    /** The special tag whose full text (name + emoji) is `text`. */
    const specialTag = (text: string) =>
      screen.queryByText((_, el) => !!el?.classList.contains('hot-day-special') && el.textContent === text);
    const anySpecial = () => document.querySelector('.hot-day-special');

    it('juhannus and itsenäisyyspäivän aatto show their own badge even below 3 offers; "· N tarjousta" with ≥ 3; plain dates unchanged', async () => {
      offersOn(FRI, 1);
      offersOn(SAT, 3);
      offersOn(HOT, 3);
      renderApp('/offers/new');
      const date = await screen.findByLabelText('Tapahtumapäivä');

      // 1 offer on juhannusperjantai: the special badge, no count, no "Kuuma päivä 🔥".
      fireEvent.change(date, { target: { value: FRI } });
      const fri = specialTag('Juhannusperjantai 🔥🥂');
      expect(fri).toBeInTheDocument();
      expect(fri!.closest('.field')).toBe(date.closest('.field'));
      // Emoji hidden from screen readers; the name is the text.
      expect(fri!.querySelector('[aria-hidden="true"]')).toHaveTextContent('🔥🥂');
      expect(within(fri!).getByText('Juhannusperjantai')).toBeInTheDocument();
      await waitFor(() => expect(requests.seen).toContain(`offers:${FRI}..${FRI}`));
      await act(() => delay(50));
      expect(screen.queryByText(/tarjousta/)).toBeNull();
      expect(screen.queryByText('Kuuma päivä 🔥')).toBeNull();

      // 3 offers on juhannuslauantai: name + emoji, then "· 3 tarjousta".
      fireEvent.change(date, { target: { value: SAT } });
      const sat = specialTag('Juhannuslauantai 🔥🥂');
      expect(sat).toBeInTheDocument();
      expect(await screen.findByText('· 3 tarjousta')).toBeInTheDocument();
      expect(sat!.parentElement).toHaveTextContent('Juhannuslauantai 🔥🥂 · 3 tarjousta');
      expect(screen.queryByText('Kuuma päivä 🔥')).toBeNull();

      // 5.12. when 6.12. is Mon–Fri; no offers at all.
      fireEvent.change(date, { target: { value: EVE } });
      expect(specialTag('Itsenäisyyspäivän aatto 🔥🇫🇮')).toBeInTheDocument();
      expect(screen.queryByText(/tarjousta/)).toBeNull();

      // 5.12. when 6.12. is a Saturday: a plain date.
      fireEvent.change(date, { target: { value: NOT_EVE } });
      expect(anySpecial()).toBeNull();
      await waitFor(() => expect(requests.seen).toContain(`offers:${NOT_EVE}..${NOT_EVE}`));
      await act(() => delay(50));
      expect(screen.queryByText('Kuuma päivä 🔥')).toBeNull();

      // A plain date with 3 offers: the existing badge, unchanged.
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(screen.getByText('3 tarjousta')).toBeInTheDocument();
      expect(anySpecial()).toBeNull();
    });

    it('English names and count', async () => {
      signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
      offersOn(EVE, 4);
      renderApp('/offers/new');
      const date = await screen.findByLabelText('Event date');
      fireEvent.change(date, { target: { value: FRI } });
      expect(specialTag('Midsummer Friday 🔥🥂')).toBeInTheDocument();
      fireEvent.change(date, { target: { value: SAT } });
      expect(specialTag('Midsummer Saturday 🔥🥂')).toBeInTheDocument();
      fireEvent.change(date, { target: { value: EVE } });
      expect(specialTag('Independence Day Eve 🔥🇫🇮')).toBeInTheDocument();
      expect(await screen.findByText('· 4 offers')).toBeInTheDocument();
    });

    it('the gig forms ignore them (gig rule only)', async () => {
      offersOn(FRI, 3);
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Alkupäivä');
      fireEvent.change(date, { target: { value: FRI } });
      await waitFor(() => expect(requests.seen).toEqual([`events:${FRI}..${FRI}`]));
      await act(() => delay(50));
      expect(anySpecial()).toBeNull();
      expect(screen.queryByText(/Juhannus/)).toBeNull();
      expect(screen.queryByText('Kuuma päivä 🔥')).toBeNull();
    });
  });

  it('skips incomplete dates from a date input', () => {
    expect(isFullDate('')).toBe(false);
    expect(isFullDate('0002-06-13')).toBe(false);
    expect(isFullDate('2030-06-13')).toBe(true);
  });
});
