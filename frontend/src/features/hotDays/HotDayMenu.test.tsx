// Manual hot-day marks in the UI (contract "Manual hot-day marks", 2026-12-09; TASK-220):
// right-click / long-press / Context-Menu key menu on Keikat rows. Synthetic data only.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DESKTOP_QUERY, TABLET_QUERY, WIDE_QUERY } from '../../lib/useMediaQuery';
import { hotDayMarks } from '../../mocks/hotDayMarkStore';
import { server } from '../../mocks/server';
import { addMockClient, addMockEvent, TEST_YEAR } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { addMockOffer } from '../../test/offerFixtures';
import { renderApp, signInMock } from '../../test/renderApp';
import { hotDayMenuItems, LONG_PRESS_MS, placeMenu } from './hotDayMenuLogic';

const COLD = `${TEST_YEAR}-06-13`;
const HOT = `${TEST_YEAR}-06-20`;
const flames = () => screen.queryAllByRole('img', { name: /^(Kuuma päivä|Hot day)/ });

/** Every hot-day request the app sends: "METHOD path[?kind]" and the PUT body. */
function recordRequests() {
  const seen: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/hot-days')) return;
    const kind = url.searchParams.get('kind');
    seen.push(`${request.method} ${url.pathname}${kind ? `?kind=${kind}` : ''}`);
  };
  server.events.on('request:start', listener);
  return { seen, stop: () => server.events.removeListener('request:start', listener) };
}

describe('hot-day menu logic', () => {
  it('items per state', () => {
    expect(hotDayMenuItems(false, false)).toEqual(['hot']);
    expect(hotDayMenuItems(true, false)).toEqual(['notHot']);
    expect(hotDayMenuItems(true, true)).toEqual(['notHot', 'reset']);
    expect(hotDayMenuItems(false, true)).toEqual(['hot', 'reset']);
  });

  it('placement: at the pointer, kept on screen', () => {
    const size = { width: 200, height: 100 };
    const vp = { width: 375, height: 812 };
    expect(placeMenu({ x: 50, y: 60 }, size, vp)).toEqual({ left: 50, top: 60 });
    // Too far right: moved left, 8 px from the edge.
    expect(placeMenu({ x: 360, y: 60 }, size, vp)).toEqual({ left: 167, top: 60 });
    // No room below: opens upwards.
    expect(placeMenu({ x: 50, y: 790 }, size, vp)).toEqual({ left: 50, top: 690 });
    // Tiny viewport: never off the top / left edge.
    expect(placeMenu({ x: 0, y: 50 }, size, { width: 150, height: 90 })).toEqual({ left: 8, top: 8 });
  });
});

describe('hot-day menu on the Keikat list', () => {
  let requests: ReturnType<typeof recordRequests>;
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    addMockEvent({ startDate: COLD, venue: 'Venue Cold' });
    for (let i = 1; i <= 3; i++) addMockEvent({ startDate: HOT, venue: `Venue Hot ${i}` });
    requests = recordRequests();
  });
  afterEach(() => requests.stop());

  async function openList(flame = 'Kuuma päivä: 3 keikkaa') {
    const rendered = renderApp('/gigs');
    const table = await screen.findByRole('table', { name: 'Keikkalista' });
    // Hot days loaded.
    await within(table).findAllByRole('img', { name: flame });
    const row = (venue: string) => within(table).getByText(venue).closest('tr')!;
    const link = (venue: string) => row(venue).querySelector<HTMLElement>('a.event-link')!;
    return { ...rendered, table, row, link };
  }
  const menu = () => screen.queryByRole('menu');
  const items = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map((i) => i.textContent);

  describe('desktop', () => {
    beforeEach(() => installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true }));

    it('right-click on a 1-gig date → "Merkitse kuumaksi 🔥" → PUT hot=true → 🔥 (merkitty); reset → automatic again', async () => {
      const { row, user } = await openList();
      expect(within(row('Venue Cold')).queryByRole('img')).toBeNull();
      // Hot row tint: only rows on a hot start date.
      expect(row('Venue Hot 1')).toHaveClass('is-hot-day');
      expect(row('Venue Cold')).not.toHaveClass('is-hot-day');

      // The browser menu is suppressed on the row.
      expect(fireEvent.contextMenu(row('Venue Cold'), { clientX: 120, clientY: 200 })).toBe(false);
      const m = await screen.findByRole('menu', { name: 'Päivä 13.6.2030' });
      expect(items()).toEqual(['Merkitse kuumaksi 🔥']);
      // At the pointer; focus on the first item.
      expect(m.parentElement).toHaveStyle({ left: '120px', top: '200px' });
      expect(within(m).getByRole('menuitem')).toHaveFocus();

      await user.click(within(m).getByRole('menuitem', { name: 'Merkitse kuumaksi 🔥' }));
      expect(menu()).toBeNull();
      const flame = await within(row('Venue Cold')).findByRole('img', { name: 'Kuuma päivä (merkitty)' });
      expect(flame).toHaveAttribute('title', 'Kuuma päivä (merkitty)');
      expect(row('Venue Cold')).toHaveClass('is-hot-day');
      expect(hotDayMarks.get(COLD)).toMatchObject({ hot: true });
      expect(requests.seen).toContain('PUT /api/hot-days/2030-06-13');
      // The gig hot days and the marks are refetched (the offer rule is not affected by marks).
      await waitFor(() =>
        expect(requests.seen.filter((r) => r.startsWith('GET /api/hot-days/marks'))).toHaveLength(2),
      );
      expect(requests.seen.filter((r) => r === 'GET /api/hot-days?kind=events')).toHaveLength(2);

      // Now hot and marked: "Merkitse ei-kuumaksi" + "Palauta automaattiseksi".
      fireEvent.contextMenu(row('Venue Cold'), { clientX: 120, clientY: 200 });
      await screen.findByRole('menu');
      await waitFor(() => expect(items()).toEqual(['Merkitse ei-kuumaksi', 'Palauta automaattiseksi']));
      await user.click(screen.getByRole('menuitem', { name: 'Palauta automaattiseksi' }));
      expect(requests.seen).toContain('DELETE /api/hot-days/2030-06-13');
      await waitFor(() => expect(within(row('Venue Cold')).queryByRole('img')).toBeNull());
      expect(row('Venue Cold')).not.toHaveClass('is-hot-day');
      expect(hotDayMarks.has(COLD)).toBe(false);
    });

    it('mark not hot on a 3-gig date → no 🔥 on its rows; then "Merkitse kuumaksi" + reset', async () => {
      const { row, user } = await openList();
      fireEvent.contextMenu(within(row('Venue Hot 2')).getByText('Venue Hot 2'), { clientX: 10, clientY: 10 });
      expect(items()).toEqual(['Merkitse ei-kuumaksi']);
      await user.click(screen.getByRole('menuitem', { name: 'Merkitse ei-kuumaksi' }));
      await waitFor(() => expect(flames()).toHaveLength(0));
      expect(row('Venue Hot 1')).not.toHaveClass('is-hot-day');
      expect(hotDayMarks.get(HOT)).toMatchObject({ hot: false });

      fireEvent.contextMenu(row('Venue Hot 1'), { clientX: 10, clientY: 10 });
      await waitFor(() => expect(items()).toEqual(['Merkitse kuumaksi 🔥', 'Palauta automaattiseksi']));
      await user.click(screen.getByRole('menuitem', { name: 'Palauta automaattiseksi' }));
      expect(await screen.findAllByRole('img', { name: 'Kuuma päivä: 3 keikkaa' })).toHaveLength(3);
    });

    it('Esc closes and returns focus to the row link; outside click and scroll close; nothing is sent', async () => {
      const { row, link, user } = await openList();
      fireEvent.contextMenu(row('Venue Cold'), { clientX: 10, clientY: 10 });
      await user.keyboard('{Escape}');
      expect(menu()).toBeNull();
      expect(link('Venue Cold')).toHaveFocus();

      fireEvent.contextMenu(row('Venue Cold'), { clientX: 10, clientY: 10 });
      expect(menu()).not.toBeNull();
      await user.click(screen.getByRole('heading', { level: 1 }));
      expect(menu()).toBeNull();

      fireEvent.contextMenu(row('Venue Cold'), { clientX: 10, clientY: 10 });
      expect(menu()).not.toBeNull();
      // A late scroll event without a move (e.g. of the scroll into view before the click) keeps it.
      fireEvent.scroll(window);
      expect(menu()).not.toBeNull();
      // A real page scroll closes it.
      const scrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');
      Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
      try {
        fireEvent.scroll(window);
      } finally {
        if (scrollY) Object.defineProperty(window, 'scrollY', scrollY);
      }
      expect(menu()).toBeNull();
      expect(requests.seen.some((r) => r.startsWith('PUT') || r.startsWith('DELETE'))).toBe(false);
    });

    it('Context-Menu key and Shift+F10 on the focused row link open it; arrows move, Tab closes', async () => {
      hotDayMarks.set(HOT, { date: HOT, hot: true, setBy: 'x', setAt: '2030-01-01T00:00:00Z' });
      const { link, user } = await openList('Kuuma päivä (merkitty)');
      link('Venue Hot 1').focus();
      fireEvent.keyDown(link('Venue Hot 1'), { key: 'ContextMenu' });
      const m = await screen.findByRole('menu', { name: 'Päivä 20.6.2030' });
      await waitFor(() => expect(items()).toEqual(['Merkitse ei-kuumaksi', 'Palauta automaattiseksi']));
      const [first, second] = within(m).getAllByRole('menuitem');
      expect(first).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(second).toHaveFocus();
      await user.keyboard('{ArrowDown}');
      expect(first).toHaveFocus();
      await user.keyboard('{End}');
      expect(second).toHaveFocus();
      await user.keyboard('{Tab}');
      expect(menu()).toBeNull();
      expect(link('Venue Hot 1')).toHaveFocus();

      await user.keyboard('{Shift>}{F10}{/Shift}');
      expect(await screen.findByRole('menu', { name: 'Päivä 20.6.2030' })).toBeInTheDocument();
      // Enter chooses the focused item.
      await user.keyboard('{Enter}');
      expect(menu()).toBeNull();
      await waitFor(() => expect(hotDayMarks.get(HOT)).toMatchObject({ hot: false }));
      expect(link('Venue Hot 1')).toHaveFocus();
    });

    it('marked-hot flame in English; a failing PUT shows an error', async () => {
      signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
      hotDayMarks.set(COLD, { date: COLD, hot: true, setBy: 'x', setAt: '2030-01-01T00:00:00Z' });
      server.use(http.put('/api/hot-days/:date', () => HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 })));
      const { user } = renderApp('/gigs');
      const table = await screen.findByRole('table', { name: 'Gig list' });
      const row = within(table).getByText('Venue Cold').closest('tr')!;
      expect(await within(row).findByRole('img', { name: 'Hot day (marked)' })).toBeInTheDocument();
      fireEvent.contextMenu(row, { clientX: 10, clientY: 10 });
      await waitFor(() => expect(items()).toEqual(['Mark not hot', 'Reset to automatic']));
      await user.click(screen.getByRole('menuitem', { name: 'Mark not hot' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the hot-day mark.');
    });

    it('the browser menu is kept outside gig rows and in the deleted view', async () => {
      const deleted = addMockEvent({ startDate: HOT, venue: 'Venue Deleted' });
      deleted.deletedAt = new Date().toISOString();
      const { user } = await openList();
      expect(fireEvent.contextMenu(screen.getByRole('heading', { level: 1 }))).toBe(true);
      expect(menu()).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Poistetut' }));
      const list = await screen.findByRole('list', { name: 'Poistetut' });
      const item = within(list).getByText(/Venue Deleted/).closest('li')!;
      // The deleted view has no hot row tint (its 🔥 stays).
      expect(within(item).getByRole('img', { name: 'Kuuma päivä: 3 keikkaa' })).toBeInTheDocument();
      expect(item).not.toHaveClass('is-hot-day');
      expect(document.querySelectorAll('.is-hot-day')).toHaveLength(0);
      expect(fireEvent.contextMenu(item)).toBe(true);
      expect(menu()).toBeNull();
    });
  });

  describe('phone (touch)', () => {
    const touch = (el: Element, type: 'touchStart' | 'touchMove' | 'touchEnd', x = 100, y = 300) => {
      const touches = type === 'touchEnd' ? [] : [{ clientX: x, clientY: y }];
      return fireEvent[type](el, { touches, changedTouches: [{ clientX: x, clientY: y }] });
    };

    it('long-press opens the menu and does not open the gig', async () => {
      const { row, link } = await openList();
      const cell = within(row('Venue Cold')).getByText('Venue Cold');
      touch(cell, 'touchStart');
      await act(() => delay(LONG_PRESS_MS + 100));
      const m = await screen.findByRole('menu', { name: 'Päivä 13.6.2030' });
      expect(m.parentElement).toHaveStyle({ left: '100px', top: '300px' });
      // Phone rows get the hot row tint too.
      expect(row('Venue Hot 1')).toHaveClass('is-hot-day');
      expect(row('Venue Cold')).not.toHaveClass('is-hot-day');
      // The touch ends: its click is cancelled (row and link), so the list stays.
      expect(touch(cell, 'touchEnd')).toBe(false);
      fireEvent.click(link('Venue Cold'));
      fireEvent.click(cell);
      expect(screen.getByRole('table', { name: 'Keikkalista' })).toBeInTheDocument();
      expect(menu()).not.toBeNull();
    });

    it('a short tap opens the gig; a moving touch (scroll) opens no menu', async () => {
      const { row } = await openList();
      const cell = within(row('Venue Cold')).getByText('Venue Cold');
      touch(cell, 'touchStart');
      touch(cell, 'touchMove', 100, 340);
      await act(() => delay(LONG_PRESS_MS + 100));
      touch(cell, 'touchEnd');
      expect(menu()).toBeNull();

      touch(cell, 'touchStart');
      expect(touch(cell, 'touchEnd')).toBe(true);
      fireEvent.click(cell);
      await waitFor(() => expect(screen.queryByRole('table', { name: 'Keikkalista' })).toBeNull());
      expect(menu()).toBeNull();
    });
  });

  describe('forms follow the effective rule', () => {
    it('new gig: a date marked hot shows the badge with "Merkitty kuumaksi"; marked not hot shows none', async () => {
      hotDayMarks.set(COLD, { date: COLD, hot: true, setBy: 'x', setAt: '2030-01-01T00:00:00Z' });
      hotDayMarks.set(HOT, { date: HOT, hot: false, setBy: 'x', setAt: '2030-01-01T00:00:00Z' });
      renderApp('/gigs/new');
      const date = await screen.findByLabelText('Alkupäivä');
      fireEvent.change(date, { target: { value: COLD } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(screen.getByText('Merkitty kuumaksi')).toBeInTheDocument();
      fireEvent.change(date, { target: { value: HOT } });
      await waitFor(() => expect(requests.seen.filter((r) => r === 'GET /api/hot-days?kind=events')).toHaveLength(2));
      await act(() => delay(50));
      expect(screen.queryByText('Kuuma päivä 🔥')).toBeNull();
    });

    it('new offer: the "hot offer date" ignores marks (automatic offer rule only)', async () => {
      const clientId = addMockClient('Client X').id;
      for (let i = 1; i <= 3; i++) addMockOffer({ clientId, eventDate: HOT, eventName: `Event ${i}` });
      hotDayMarks.set(COLD, { date: COLD, hot: true, setBy: 'x', setAt: '2030-01-01T00:00:00Z' });
      hotDayMarks.set(HOT, { date: HOT, hot: false, setBy: 'x', setAt: '2030-01-01T00:00:00Z' });
      renderApp('/offers/new');
      const date = await screen.findByLabelText('Tapahtumapäivä');
      fireEvent.change(date, { target: { value: HOT } });
      expect(await screen.findByText('Kuuma päivä 🔥')).toBeInTheDocument();
      expect(screen.getByText('3 tarjousta')).toBeInTheDocument();
      fireEvent.change(date, { target: { value: COLD } });
      await waitFor(() => expect(requests.seen.filter((r) => r === 'GET /api/hot-days?kind=offers')).toHaveLength(2));
      await act(() => delay(50));
      expect(screen.queryByText('Kuuma päivä 🔥')).toBeNull();
    });
  });
});
