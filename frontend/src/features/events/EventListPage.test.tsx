import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { createQueryClient } from '../../queryClient';
import { formatMoney } from '../../lib/format';
import { DESKTOP_QUERY, TABLET_QUERY, WIDE_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { addInvoiceRow, logEvent, yearTotals } from '../../mocks/eventStore';
import { server } from '../../mocks/server';
import { http, HttpResponse } from 'msw';
import type { InvoiceRowStatus } from '../../api/enums';
import { addMockClient, addMockEvent, partnerA, partnerB, staffMockEvent, TEST_YEAR } from '../../test/eventFixtures';
import { installMatchMedia } from '../../test/matchMedia';
import { currentSearch, renderApp, signInMock } from '../../test/renderApp';

const fi = (cents: number) => formatMoney(cents, 'fi').replace(/\s/g, ' ');
const table = () => screen.getByRole('table', { name: 'Keikkalista' });
const rows = () => within(table()).getAllByRole('row').filter((r) => r.closest('tbody'));
/** Accessible names of the event links, in row order ("Lineup · Venue"). */
const eventNames = () =>
  rows().map((r) => within(r).getByRole('link', { name: /·/ }).textContent!.replace(/\s+/g, ' ').trim());
const venues = () => eventNames().map((n) => n.split(' · ')[1]);

const FULL = ['Person 1', 'Person 2', 'Person 3', 'Person 4'];

function UrlProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{decodeURIComponent(pathname + search)}</output>;
}

/** Like `renderApp`, plus `url()`: the current path + query (decoded), to "reload" with it. */
function renderAppWithUrl(path: string) {
  const user = userEvent.setup();
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <App queryClient={createQueryClient({ retry: false })} />
      <UrlProbe />
    </MemoryRouter>,
  );
  return { ...result, user, url: () => screen.getByTestId('url').textContent };
}

describe('event list (UC-003)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  it('lists the SOLD events of the year by date, newest first (Tila filter on by default); the year summary is unfiltered', async () => {
    addMockEvent({ startDate: `${TEST_YEAR}-09-01`, venue: 'Venue Y', priceCents: 200000 });
    const full = addMockEvent({ startDate: `${TEST_YEAR}-03-01`, venue: 'Venue X', additionalSalesCents: 10000 });
    staffMockEvent(full, FULL);
    const cancelled = addMockEvent({ startDate: `${TEST_YEAR}-05-01`, venue: 'Venue V', priceCents: 10000 });
    cancelled.status = 'CANCELLED';
    addMockEvent({ startDate: `${TEST_YEAR + 1}-01-10`, venue: 'Venue Next' });

    installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
    const { url } = renderAppWithUrl('/gigs');
    await screen.findByRole('heading', { name: `Keikat ${TEST_YEAR}` });
    // TASK-192: newest / future first by default; the URL stays clean.
    await waitFor(() => expect(venues()).toEqual(['Venue Y', 'Venue X']));
    expect(url()).toBe('/gigs');
    // Header titles (the sort buttons; the filter buttons are icons).
    expect(within(table()).getAllByRole('columnheader').map((h) => within(h).getAllByRole('button')[0]!.textContent)).toEqual([
      'Kokoonpano',
      'Päivä',
      'Paikka',
      'Asiakas',
      'Tila',
      'Laskutus',
      'Miehitys kesken',
      'Myyjä',
      'Tuottaja',
      'Kokonaishinta',
      'Kulut, budjetti',
      'Kulut, toteuma',
      'Kate-%',
    ]);
    // Column priorities (TASK-147): 2 hidden below 1100 px, 3 below 1400 px of table width.
    expect(within(table()).getAllByRole('columnheader').map((h) => h.getAttribute('data-priority'))).toEqual([
      '1', '1', '1', '2', '1', '2', '2', '2', '3', '1', '3', '3', '1',
    ]);
    expect(within(rows()[0]!).getAllByRole('cell').map((c) => c.getAttribute('data-priority'))).toEqual([
      '1', '1', '1', '2', '1', '2', '2', '2', '3', '1', '3', '3', '1',
    ]);
    expect(within(table()).getByRole('columnheader', { name: /Päivä/ })).toHaveAttribute('aria-sort', 'descending');
    // TASK-192: no "Laskuttamatta" column in the list (it stays on the gig page).
    expect(within(table()).queryByRole('columnheader', { name: /Laskuttamatta/ })).not.toBeInTheDocument();
    expect(table().querySelector('.event-col-balance')).toBeNull();
    expect(rows()[1]).toHaveTextContent(fi(110000));
    expect(rows()[1]).not.toHaveTextContent('Miehitys kesken');
    expect(rows()[0]).toHaveTextContent('Miehitys kesken');
    expect(within(rows()[1]!).getByRole('link', { name: 'Template A · Venue X' })).toHaveAttribute(
      'href',
      `/gigs/${full.id}`,
    );
    // The default "SOLD" = Tuleva + Soitettu: the Tila filter is on, cancelled are hidden.
    expect(within(table()).getByRole('button', { name: 'Suodata: Tila' })).toHaveClass('is-active');
    expect(screen.getByText('Näytetään 2 / 3')).toHaveAttribute('role', 'status');

    const summary = screen.getByRole('region', { name: 'Vuosi yhteensä' });
    // Sold gigs sum includes the cancelled event (BR-082) even though the list hides it.
    expect(within(summary).getByText('Myytyjen keikkojen summa').nextSibling).toHaveTextContent(
      fi(110000 + 200000 + 10000),
    );
    expect(within(summary).getByText('Keikkoja').nextSibling).toHaveTextContent('2');
    expect(summary).toHaveTextContent('Lisäksi peruttuja keikkoja: 1');
    // No filter dropdowns / toggles above the table any more; the search stays.
    expect(screen.queryByRole('combobox', { name: 'Myyjä' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Näytä myös perutut' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tulevat' })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Haku' })).toBeInTheDocument();
  });

  it('shows played and cancelled events through the Tila filter (Tuleva / Soitettu / Peruttu)', async () => {
    signInMock().selectedYear = 2020;
    addMockEvent({ startDate: '2020-02-01', venue: 'Venue Old' });
    const cancelled = addMockEvent({ startDate: '2020-03-01', venue: 'Venue Gone' });
    cancelled.status = 'CANCELLED';
    installMatchMedia({ [TABLET_QUERY]: true });
    const { user } = renderApp('/gigs');
    await waitFor(() => expect(venues()).toEqual(['Venue Old']));
    expect(within(rows()[0]!).getByText('Soitettu')).toHaveClass('tag-ok');

    await user.click(within(table()).getByRole('button', { name: 'Suodata: Tila' }));
    const popover = screen.getByRole('dialog', { name: 'Suodata: Tila' });
    // Values of the data plus the selected ones (the default Tuleva), in status order.
    expect(within(popover).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)).toEqual([
      'Tuleva',
      'Soitettu',
      'Peruttu',
    ]);
    expect(within(popover).getByRole('checkbox', { name: 'Soitettu' })).toBeChecked();
    expect(within(popover).getByRole('checkbox', { name: 'Peruttu' })).not.toBeChecked();
    await user.click(within(popover).getByRole('checkbox', { name: 'Peruttu' }));
    await user.click(within(popover).getByRole('button', { name: 'OK' }));
    expect(venues()).toEqual(['Venue Gone', 'Venue Old']);
    expect(within(rows()[0]!).getByText('Peruttu')).toHaveClass('tag-danger');
    // Every value selected = no filter.
    expect(within(table()).getByRole('button', { name: 'Suodata: Tila' })).not.toHaveClass('is-active');
  });

  it('keeps an explicit "every status" Tila choice in the URL, so it survives a reload (F-008)', async () => {
    signInMock().selectedYear = 2020;
    addMockEvent({ startDate: '2020-02-01', venue: 'Venue Old' });
    const cancelled = addMockEvent({ startDate: '2020-03-01', venue: 'Venue Gone' });
    cancelled.status = 'CANCELLED';
    installMatchMedia({ [TABLET_QUERY]: true });

    // Tick "Peruttu" (= every status): the URL gets the "all" marker, the table shows no filter.
    const first = renderAppWithUrl('/gigs');
    await waitFor(() => expect(venues()).toEqual(['Venue Old']));
    await first.user.click(within(table()).getByRole('button', { name: 'Suodata: Tila' }));
    const popover = screen.getByRole('dialog', { name: 'Suodata: Tila' });
    await first.user.click(within(popover).getByRole('checkbox', { name: 'Peruttu' }));
    await first.user.click(within(popover).getByRole('button', { name: 'OK' }));
    expect(venues()).toEqual(['Venue Gone', 'Venue Old']);
    expect(first.url()).toBe('/gigs?f.allStatuses=1');
    expect(screen.queryByRole('button', { name: 'Tyhjennä suodattimet' })).not.toBeInTheDocument();
    const reloadUrl = first.url();
    first.unmount();

    // "Reload": the same rows; the Tila filter is not active and no "Clear filters" is offered.
    const second = renderAppWithUrl(reloadUrl);
    await waitFor(() => expect(venues()).toEqual(['Venue Gone', 'Venue Old']));
    expect(within(table()).getByRole('button', { name: 'Suodata: Tila' })).not.toHaveClass('is-active');
    expect(screen.queryByRole('button', { name: 'Tyhjennä suodattimet' })).not.toBeInTheDocument();
    second.unmount();

    // "Tyhjennä suodattimet" also shows every status, and so does a reload after it.
    const third = renderAppWithUrl('/gigs?f.status=CANCELLED');
    await waitFor(() => expect(venues()).toEqual(['Venue Gone']));
    await third.user.click(screen.getByRole('button', { name: 'Tyhjennä suodattimet' }));
    expect(venues()).toEqual(['Venue Gone', 'Venue Old']);
    const clearedUrl = third.url();
    expect(clearedUrl).toBe('/gigs?f.allStatuses=1');
    third.unmount();
    renderAppWithUrl(clearedUrl);
    await waitFor(() => expect(venues()).toEqual(['Venue Gone', 'Venue Old']));
  });

  it('a plain /events link still opens with the default Tila filter (F-008)', async () => {
    signInMock().selectedYear = 2020;
    addMockEvent({ startDate: '2020-02-01', venue: 'Venue Old' });
    const cancelled = addMockEvent({ startDate: '2020-03-01', venue: 'Venue Gone' });
    cancelled.status = 'CANCELLED';
    installMatchMedia({ [TABLET_QUERY]: true });
    const { url } = renderAppWithUrl('/gigs');
    await waitFor(() => expect(venues()).toEqual(['Venue Old']));
    expect(within(table()).getByRole('button', { name: 'Suodata: Tila' })).toHaveClass('is-active');
    expect(url()).toBe('/gigs');
  });

  it('filters in the column headers (seller, staffing, client, lineup, venue, producer), AND with the search', async () => {
    const clientId = addMockClient('Client X').id;
    const staffed = addMockEvent({ venue: 'Venue X', notes: 'Outdoor stage', clientId });
    staffMockEvent(staffed, FULL);
    addMockEvent({ venue: 'Venue Y', sellerId: partnerB().id, startDate: `${TEST_YEAR}-07-01` });
    addMockEvent({ venue: 'Venue Z', producerId: partnerB().id, startDate: `${TEST_YEAR}-08-01`, clientId });
    installMatchMedia({ [TABLET_QUERY]: true });
    const { user } = renderApp('/gigs');
    await waitFor(() => expect(rows()).toHaveLength(3));
    for (const column of ['Kokoonpano', 'Paikka', 'Asiakas', 'Tila', 'Miehitys kesken', 'Myyjä', 'Tuottaja']) {
      expect(within(table()).getByRole('button', { name: `Suodata: ${column}` })).toBeInTheDocument();
    }

    const pick = async (column: string, ...values: string[]) => {
      await user.click(within(table()).getByRole('button', { name: `Suodata: ${column}` }));
      const popover = screen.getByRole('dialog', { name: `Suodata: ${column}` });
      await user.click(within(popover).getByRole('button', { name: 'Tyhjennä' }));
      for (const v of values) await user.click(within(popover).getByRole('checkbox', { name: v }));
      await user.click(within(popover).getByRole('button', { name: 'OK' }));
    };

    await pick('Myyjä', 'Partner B');
    expect(venues()).toEqual(['Venue Y']);
    await user.click(screen.getByRole('button', { name: 'Tyhjennä suodattimet' }));
    // "Clear filters" clears the default status filter too (every status shown).
    expect(rows()).toHaveLength(3);

    await pick('Miehitys kesken', 'Kyllä');
    expect(venues()).toEqual(['Venue Z', 'Venue Y']);
    await pick('Asiakas', 'Client X');
    expect(venues()).toEqual(['Venue Z']);
    await user.click(screen.getByRole('button', { name: 'Tyhjennä suodattimet' }));

    await pick('Asiakas', '(tyhjä)');
    expect(venues()).toEqual(['Venue Y']);
    await user.click(screen.getByRole('button', { name: 'Tyhjennä suodattimet' }));

    await pick('Tuottaja', 'Partner B');
    expect(venues()).toEqual(['Venue Z']);
    await user.click(screen.getByRole('button', { name: 'Tyhjennä suodattimet' }));
    await pick('Paikka', 'Venue X', 'Venue Y');
    await pick('Kokoonpano', 'Template A');
    expect(venues()).toEqual(['Venue Y', 'Venue X']);

    // The search narrows the rows from the API; the column filters still apply.
    await user.type(screen.getByRole('searchbox', { name: 'Haku' }), 'outdoor');
    await waitFor(() => expect(venues()).toEqual(['Venue X']));
    await user.clear(screen.getByRole('searchbox', { name: 'Haku' }));
    await user.type(screen.getByRole('searchbox', { name: 'Haku' }), 'nothing at all');
    expect(await screen.findByText('Ei hakuehtoja vastaavia keikkoja.')).toBeInTheDocument();
  });

  it('keeps the filters and sort in the URL and shows a message when the filters hide every row', async () => {
    addMockEvent({ venue: 'Venue X', priceCents: 100000 });
    addMockEvent({ venue: 'Venue Y', priceCents: 300000, startDate: `${TEST_YEAR}-07-01` });
    installMatchMedia({ [TABLET_QUERY]: true });
    const { user } = renderApp(`/gigs?sort=total&dir=desc&f.seller=${partnerA().id}`);
    await waitFor(() => expect(venues()).toEqual(['Venue Y', 'Venue X']));
    expect(within(table()).getByRole('columnheader', { name: /Kokonaishinta/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    // A URL with filters but no status filter still gets the default.
    expect(within(table()).getByRole('button', { name: 'Suodata: Tila' })).toHaveClass('is-active');
    expect(within(table()).getByRole('button', { name: 'Suodata: Myyjä' })).toHaveClass('is-active');

    await user.click(within(table()).getByRole('button', { name: 'Suodata: Tila' }));
    const popover = screen.getByRole('dialog', { name: 'Suodata: Tila' });
    await user.click(within(popover).getByRole('button', { name: 'Tyhjennä' }));
    // Values of the data + the selected ones: no cancelled events, so no "Peruttu".
    expect(within(popover).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)).toEqual([
      'Tuleva',
      'Soitettu',
    ]);
    await user.click(within(popover).getByRole('checkbox', { name: 'Soitettu' }));
    await user.click(within(popover).getByRole('button', { name: 'OK' }));
    expect(await screen.findByText('Ei suodattimia vastaavia keikkoja.')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Tyhjennä suodattimet' })[0]!);
    await waitFor(() => expect(rows()).toHaveLength(2));

    // The filters live in the URL: they survive a trip to the Deleted view.
    await user.click(within(table()).getByRole('button', { name: 'Suodata: Paikka' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Suodata: Paikka' })).getByRole('checkbox', { name: 'Venue X' }));
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(venues()).toEqual(['Venue Y']);
    await user.click(screen.getByRole('button', { name: 'Poistetut' }));
    expect(await screen.findByText(`Ei poistettuja keikkoja vuonna ${TEST_YEAR}.`)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keikat' }));
    await waitFor(() => expect(venues()).toEqual(['Venue Y']));
  });

  it('shows "Laskutus" as one invoicing state tag, sorted, with one Laskutus filter', async () => {
    signInMock().selectedYear = 2020;
    // Default mock gig total: 1 000,00 €.
    const add = (day: string, venue: string, rows: [InvoiceRowStatus, number][], priceCents = 100000) => {
      const e = addMockEvent({ startDate: `2020-${day}`, venue, priceCents });
      for (const [status, amountCents] of rows) {
        addInvoiceRow(db.events, e, { description: 'Invoice', amountCents, status }, partnerA().id);
      }
      return e;
    };
    add('01-05', 'Venue Full', [['SENT', 120000]]);
    add('01-04', 'Venue Partly', [['SENT', 40000]]);
    add('01-03', 'Venue Open', [['SENT', 40000], ['NOT_SENT', 60000]]);
    add('01-02', 'Venue New', []);
    add('01-01', 'Venue Zero', [], 0);
    installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
    const { user, url } = renderAppWithUrl(`/gigs`);
    await waitFor(() => expect(venues()).toHaveLength(5));
    const cell = (venue: string, label: string) => {
      const row = rows()[venues().indexOf(venue)]!;
      return within(row).getAllByRole('cell').find((c) => c.getAttribute('data-label') === label)!;
    };
    /** The single tag of the Laskutus cell (tone class + text), or '–'. */
    const tag = (venue: string) => {
      const c = cell(venue, 'Laskutus');
      const tags = c.querySelectorAll('.tag');
      expect(tags.length).toBeLessThanOrEqual(1);
      const t = tags[0];
      return t ? `${[...t.classList].find((k) => k.startsWith('tag-'))} ${t.textContent}` : c.textContent;
    };
    expect(tag('Venue Zero')).toBe('–');
    // Played without invoice rows: no label before the first invoice (owner decision 2026-11-07).
    expect(tag('Venue New')).toBe('–');
    expect(tag('Venue Open')).toBe('tag-yellow Avoimia laskuja');
    expect(tag('Venue Partly')).toBe('tag-info Osittain laskutettu');
    expect(tag('Venue Full')).toBe('tag-ok-strong Laskutettu');
    // TASK-192: no Laskuttamatta cell in the list (the balance is on the gig page only).
    expect(cell('Venue New', 'Laskuttamatta')).toBeUndefined();

    await user.click(within(table()).getByRole('button', { name: /^Laskutus/ }));
    expect(venues()).toEqual(['Venue Zero', 'Venue New', 'Venue Open', 'Venue Partly', 'Venue Full']);

    // One filter button in the Laskutus header; no Maksut filter.
    expect(within(table()).queryByRole('button', { name: 'Suodata: Maksut' })).not.toBeInTheDocument();
    await user.click(within(table()).getByRole('button', { name: 'Suodata: Laskutus' }));
    let popover = screen.getByRole('dialog', { name: 'Suodata: Laskutus' });
    const options = () => within(popover).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent);
    expect(options()).toEqual(['–', 'Avoimia laskuja', 'Osittain laskutettu', 'Laskutettu']);
    await user.click(within(popover).getByRole('button', { name: 'Tyhjennä' }));
    await user.click(within(popover).getByRole('checkbox', { name: 'Avoimia laskuja' }));
    await user.click(within(popover).getByRole('button', { name: 'OK' }));
    expect(venues()).toEqual(['Venue Open']);
    expect(url()).toContain('f.invoiceState=OPEN_INVOICES');

    await user.click(within(table()).getByRole('button', { name: 'Suodata: Laskutus' }));
    popover = screen.getByRole('dialog', { name: 'Suodata: Laskutus' });
    await user.click(within(popover).getByRole('button', { name: 'Tyhjennä' }));
    await user.click(within(popover).getByRole('checkbox', { name: 'Osittain laskutettu' }));
    await user.click(within(popover).getByRole('checkbox', { name: 'Laskutettu' }));
    await user.click(within(popover).getByRole('button', { name: 'OK' }));
    expect(venues().sort()).toEqual(['Venue Full', 'Venue Partly']);
    expect(url()).toContain('f.invoiceState=PARTLY_INVOICED');
    expect(url()).toContain('FULLY_INVOICED');
    expect(within(table()).getByRole('button', { name: 'Suodata: Laskutus' })).toHaveAccessibleDescription('Suodatin käytössä');
  });

  it('phone rows (TASK-175): lineup, status tag, total and invoicing tag on line 1, the one invoicing state tag, low-priority money hidden', async () => {
    signInMock().selectedYear = 2020;
    const e = addMockEvent({ startDate: '2020-02-01', venue: 'Venue Card', priceCents: 100000 });
    addInvoiceRow(db.events, e, { description: 'Invoice', amountCents: 100000, status: 'NOT_SENT' }, partnerA().id);
    installMatchMedia({});
    renderApp('/gigs');
    await waitFor(() => expect(venues()).toEqual(['Venue Card']));
    const card = rows()[0]!; // one compact row
    const invoicing = within(card).getAllByRole('cell').find((c) => c.getAttribute('data-label') === 'Laskutus')!;
    expect(invoicing.querySelectorAll('.tag')).toHaveLength(1);
    expect(within(invoicing).getByText('Avoimia laskuja')).toHaveClass('tag', 'tag-yellow');
    // Line 1: lineup, status tag … invoicing tag, total (price last, at the right edge).
    expect(invoicing).toHaveClass('cell-end');
    const cellOf = (label: string) => within(card).getAllByRole('cell').find((c) => c.getAttribute('data-label') === label)!;
    expect(cellOf('Kokoonpano')).toHaveClass('cell-primary');
    expect(within(cellOf('Kokoonpano')).getByRole('link')).toBeInTheDocument();
    expect(cellOf('Kokonaishinta')).toHaveClass('cell-main');
    expect(cellOf('Tila')).toHaveClass('cell-inline');
    expect(cellOf('Tila').querySelector('.tag')).not.toBeNull();
    // Visual order on line 1 comes from the CSS order: title 0 · inline 1 · end 2 · main 3.
    const rank = (c: Element) => ['cell-primary', 'cell-inline', 'cell-end', 'cell-main'].findIndex((k) => c.classList.contains(k));
    const line1 = within(card).getAllByRole('cell').filter((c) => rank(c) >= 0).sort((a, b) => rank(a) - rank(b));
    expect(line1.map((c) => c.getAttribute('data-label'))).toEqual(['Kokoonpano', 'Tila', 'Laskutus', 'Kokonaishinta']);
    // The full lineup name stays available when the title truncates.
    expect(within(cellOf('Kokoonpano')).getByRole('link')).toHaveAttribute('title');
    // Line 2 values without labels; Kate-% too (just "x % tot. y %").
    for (const line2 of ['Päivä', 'Paikka', 'Kate-%']) expect(cellOf(line2), line2).toHaveClass('cell-bare');
    // The client name is shown bare (no "Asiakas" label) and stays visible on phones.
    expect(cellOf('Asiakas')).toHaveClass('cell-bare');
    expect(cellOf('Asiakas')).not.toHaveClass('hide-phone');
    for (const hidden of ['Myyjä', 'Tuottaja', 'Kulut, budjetti', 'Kulut, toteuma']) {
      expect(cellOf(hidden), hidden).toHaveClass('hide-phone');
    }
    expect(cellOf('Laskuttamatta')).toBeUndefined();
  });

  it('sorts by any column header', async () => {
    addMockEvent({ venue: 'Venue B', startDate: `${TEST_YEAR}-03-01`, priceCents: 300000 });
    addMockEvent({ venue: 'Venue A', startDate: `${TEST_YEAR}-04-01`, priceCents: 100000 });
    installMatchMedia({ [TABLET_QUERY]: true });
    const { user, url } = renderAppWithUrl('/gigs');
    // Default: date descending (TASK-192); the date header toggles to ascending and back.
    await waitFor(() => expect(venues()).toEqual(['Venue A', 'Venue B']));
    await user.click(within(table()).getByRole('button', { name: /^Päivä/ }));
    expect(venues()).toEqual(['Venue B', 'Venue A']);
    expect(url()).toBe('/gigs?sort=date&dir=asc');
    await user.click(within(table()).getByRole('button', { name: /^Päivä/ }));
    expect(venues()).toEqual(['Venue A', 'Venue B']);
    expect(url()).toBe('/gigs?sort=date&dir=desc');
    await user.click(within(table()).getByRole('button', { name: /^Paikka/ }));
    expect(venues()).toEqual(['Venue A', 'Venue B']);
    await user.click(within(table()).getByRole('button', { name: /^Kokonaishinta/ }));
    expect(venues()).toEqual(['Venue A', 'Venue B']);
    await user.click(within(table()).getByRole('button', { name: /^Kokonaishinta/ }));
    expect(venues()).toEqual(['Venue B', 'Venue A']);
  });

  it('falls back to the default date-descending sort for an old ?sort=balance URL (TASK-192)', async () => {
    addMockEvent({ venue: 'Venue B', startDate: `${TEST_YEAR}-03-01`, priceCents: 300000 });
    addMockEvent({ venue: 'Venue A', startDate: `${TEST_YEAR}-04-01`, priceCents: 100000 });
    installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
    const { user } = renderApp('/gigs?sort=balance&dir=asc');
    await waitFor(() => expect(venues()).toEqual(['Venue A', 'Venue B']));
    expect(within(table()).getByRole('columnheader', { name: /Päivä/ })).toHaveAttribute('aria-sort', 'descending');
    // The date header still flips from the effective default.
    await user.click(within(table()).getByRole('button', { name: /^Päivä/ }));
    expect(venues()).toEqual(['Venue B', 'Venue A']);
  });

  it('shows cards with every figure and a Filters sheet on phones', async () => {
    addMockEvent({ venue: 'Venue X' });
    const { user } = renderApp('/gigs');
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toHaveTextContent('Template A · Venue X');
    // Every column is a labelled line of the card (economics included).
    expect(within(rows()[0]!).getAllByRole('cell').map((c) => c.getAttribute('data-label'))).toEqual(
      expect.arrayContaining(['Kate-%', 'Laskutus']),
    );
    expect(within(rows()[0]!).getAllByRole('cell').map((c) => c.getAttribute('data-label'))).not.toContain('Laskuttamatta');
    // Kate-%: budget and actual ("tot. x %") are separate lines (block elements, eventList.css).
    const margin = within(rows()[0]!).getAllByRole('cell').find((c) => c.getAttribute('data-label') === 'Kate-%')!;
    expect(margin.querySelector('.event-margin-budget')).toHaveTextContent(/^\S+\s%$/);
    expect(margin.querySelector('.event-margin-actual')).toHaveTextContent(/^tot\. \S+\s%$/);
    await user.click(screen.getByRole('button', { name: 'Suodattimet' }));
    const sheet = screen.getByRole('dialog', { name: 'Suodattimet' });
    for (const column of ['Kokoonpano', 'Paikka', 'Asiakas', 'Tila', 'Laskutus', 'Miehitys kesken', 'Myyjä', 'Tuottaja']) {
      expect(within(sheet).getByRole('button', { name: column })).toBeInTheDocument();
    }
    expect(within(sheet).queryByRole('button', { name: 'Maksut' })).not.toBeInTheDocument();
  });

  it('opens at the top: newest first (TASK-192), no scroll to the first upcoming event (TASK-191)', async () => {
    const year = new Date().getFullYear();
    signInMock().selectedYear = year;
    db.events.events.length = 0; // only this test's events in the current year
    addMockEvent({ startDate: `${year}-01-01`, venue: 'Venue Past' });
    addMockEvent({ startDate: `${year}-12-31`, venue: 'Venue Upcoming' });
    const scrolled: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
      installMatchMedia({ [TABLET_QUERY]: true });
      const { container } = renderApp('/gigs');
      expect(await screen.findByText('Venue Upcoming')).toBeInTheDocument();
      const rowsText = [...container.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
      const past = rowsText.findIndex((r) => r.includes('Venue Past'));
      expect(rowsText.findIndex((r) => r.includes('Venue Upcoming'))).toBeGreaterThanOrEqual(0);
      expect(past).toBeGreaterThan(rowsText.findIndex((r) => r.includes('Venue Upcoming')));
      expect(scrolled).toHaveLength(0);
      expect(container.querySelector('.is-first-upcoming')).toBeNull();
      expect(scrollTo).toHaveBeenCalledWith(0, 0);
    } finally {
      Element.prototype.scrollIntoView = original;
      scrollTo.mockRestore();
    }
  });

  it('shows an empty state with a New gig action', async () => {
    renderApp('/gigs');
    expect(await screen.findByText(`Ei keikkoja vuonna ${TEST_YEAR}.`)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Uusi keikka' }).length).toBeGreaterThan(0);
  });

  it('lists deleted events separately and restores them (UC-025)', async () => {
    addMockEvent({ venue: 'Venue X' });
    const deleted = addMockEvent({ venue: 'Venue Deleted' });
    deleted.status = 'CANCELLED';
    deleted.deletedAt = new Date().toISOString();
    logEvent(db.events, deleted.id, 'DELETED', partnerA().id, {}, 'Duplicate');

    const { user } = renderApp('/gigs');
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Poistetut' }));
    const deletedList = await screen.findByRole('list', { name: 'Poistetut' });
    expect(deletedList).toHaveTextContent('Venue Deleted');
    expect(deletedList).toHaveTextContent('Peruttu');

    await user.click(within(deletedList).getByRole('button', { name: /Palauta/ }));
    expect(await screen.findByText(/Keikka palautettu/)).toBeInTheDocument();
    expect(await screen.findByText(`Ei poistettuja keikkoja vuonna ${TEST_YEAR}.`)).toBeInTheDocument();
    expect(deleted.deletedAt).toBeNull();
  });

  it('works in English', async () => {
    signInMock('partner.b@example.com').selectedYear = TEST_YEAR;
    addMockEvent();
    installMatchMedia({ [TABLET_QUERY]: true });
    renderApp('/gigs');
    expect(await screen.findByRole('heading', { name: `Gigs ${TEST_YEAR}` })).toBeInTheDocument();
    expect(await screen.findByText('Sold gigs sum')).toBeInTheDocument();
    expect(screen.getByText('Not fully staffed', { selector: '.tag' })).toBeInTheDocument();
    const eventTable = screen.getByRole('table', { name: 'Gig list' });
    expect(within(eventTable).getByRole('button', { name: 'Filter: Status' })).toHaveClass('is-active');
    expect(within(eventTable).getByRole('button', { name: 'Filter: Not fully staffed' })).toBeInTheDocument();
  });
});

describe('event list paging (TASK-193)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  const pager = () => screen.queryByRole('navigation', { name: 'Sivutus' });
  /** 101 SOLD events, Venue 001 on Jan 1 … Venue 101 on Apr 11 (one a day). */
  function add101Events() {
    for (let i = 1; i <= 101; i++) {
      const date = new Date(Date.UTC(TEST_YEAR, 0, i)).toISOString().slice(0, 10);
      addMockEvent({ startDate: date, venue: `Venue ${String(i).padStart(3, '0')}` });
    }
  }

  it('shows 100 events a page after the sort and filters; a sort change goes back to page 1', async () => {
    add101Events();
    installMatchMedia({ [TABLET_QUERY]: true });
    const { user } = renderApp('/gigs');
    await waitFor(() => expect(rows()).toHaveLength(100));
    // Newest first: page 1 = Venue 101 … Venue 002.
    expect(venues()[0]).toBe('Venue 101');
    expect(venues()[99]).toBe('Venue 002');
    expect(within(pager()!).getByText('1–100 / 101')).toBeInTheDocument();

    await user.click(within(pager()!).getByRole('button', { name: 'Seuraava' }));
    expect(currentSearch().get('page')).toBe('2');
    expect(venues()).toEqual(['Venue 001']);
    expect(within(pager()!).getByText('101–101 / 101')).toBeInTheDocument();

    // Date ascending: back to page 1, oldest first.
    await user.click(within(table()).getByRole('button', { name: /^Päivä/ }));
    expect(currentSearch().has('page')).toBe(false);
    expect(currentSearch().get('dir')).toBe('asc');
    await waitFor(() => expect(venues()[0]).toBe('Venue 001'));
  });

  it('keeps the page from the URL (reload) and a search goes back to page 1', async () => {
    add101Events();
    installMatchMedia({ [TABLET_QUERY]: true });
    const { user } = renderApp('/gigs?page=2');
    await waitFor(() => expect(venues()).toEqual(['Venue 001']));

    await user.type(screen.getByRole('searchbox', { name: 'Haku' }), 'Venue 0');
    await waitFor(() => expect(currentSearch().get('q')).toBe('Venue 0'));
    expect(currentSearch().has('page')).toBe(false);
    // Venue 001 … Venue 099 fit on one page.
    await waitFor(() => expect(rows()).toHaveLength(99));
    expect(pager()).not.toBeInTheDocument();
  });
});

describe('producer counts per quarter (TASK-203)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  const producerTable = () => screen.getByRole('table', { name: 'Tuottajat' });
  /** Cell texts per row (header, body rows, totals row). */
  const cells = () =>
    within(producerTable())
      .getAllByRole('row')
      .map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent));

  it('shows SOLD events per producer and quarter with a totals row, under the tiles', async () => {
    const a = partnerA().id;
    const b = partnerB().id;
    addMockEvent({ startDate: `${TEST_YEAR}-01-15`, producerId: a });
    addMockEvent({ startDate: `${TEST_YEAR}-03-31`, producerId: a });
    addMockEvent({ startDate: `${TEST_YEAR}-04-01`, producerId: b });
    addMockEvent({ startDate: `${TEST_YEAR}-12-31`, producerId: a });
    // Not counted: cancelled, deleted, another year.
    addMockEvent({ startDate: `${TEST_YEAR}-05-01`, producerId: b }).status = 'CANCELLED';
    addMockEvent({ startDate: `${TEST_YEAR}-06-01`, producerId: b }).deletedAt = `${TEST_YEAR}-06-02T10:00:00Z`;
    addMockEvent({ startDate: `${TEST_YEAR + 1}-01-10`, producerId: a });

    installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true });
    renderApp('/gigs');
    const summary = await screen.findByRole('region', { name: 'Vuosi yhteensä' });
    expect(within(summary).getByRole('table', { name: 'Tuottajat' })).toBe(producerTable());

    expect(cells()).toEqual([
      ['Tuottaja', 'Q1', 'Q2', 'Q3', 'Q4', 'Yhteensä'],
      ['Partner A', '2', '0', '0', '1', '3'],
      ['Partner B', '0', '1', '0', '0', '1'],
      ['Partner C', '0', '0', '0', '0', '0'],
      ['Yhteensä', '2', '1', '0', '1', '4'],
    ]);
    // Numbers right-aligned with tabular figures (.num); the totals row is the table footer (bold).
    const rowsOf = within(producerTable()).getAllByRole('row');
    within(rowsOf[1]!)
      .getAllByRole('cell')
      .forEach((c) => expect(c).toHaveClass('num'));
    expect(rowsOf[4]!.closest('tfoot')).not.toBeNull();
    // Grand total = the "Keikkoja" tile.
    expect(within(summary).getByText('Keikkoja').nextSibling).toHaveTextContent('4');

    // TASK-213: two blocks in the summary body (side by side from 1080 px via CSS): the six tiles
    // with the cancelled line under them, then the producer table; tile order unchanged.
    const body = summary.querySelector('.event-year-summary-body')!;
    const [tiles, table] = [...body.children];
    expect(tiles).toHaveClass('event-year-summary-tiles');
    expect(table).toContainElement(producerTable());
    expect(body.children).toHaveLength(2);
    expect([...tiles!.querySelectorAll('.stat-tile-label')].map((l) => l.textContent)).toEqual([
      'Keikkoja',
      'Myytyjen keikkojen summa',
      'Kulut, budjetti',
      'Kulut, toteuma',
      'Kate, budjetti',
      'Kate, toteuma',
    ]);
    expect(tiles!.lastElementChild).toHaveTextContent(/peru/i);
  });

  it('is in English with the language switched', async () => {
    addMockEvent({ startDate: `${TEST_YEAR}-08-01` });
    // The UI language follows the signed-in partner's language.
    partnerA().language = 'en';
    renderApp('/gigs');
    const table = await screen.findByRole('table', { name: 'Producer counts' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Producer',
      'Q1',
      'Q2',
      'Q3',
      'Q4',
      'Total',
    ]);
    expect(within(table).getByRole('rowheader', { name: 'Total' }).closest('tfoot')).not.toBeNull();
  });

  it('does not crash on a partnerId missing from the reference data (shown as –)', async () => {
    const summary = yearTotals(db.events, TEST_YEAR, db.partners);
    server.use(
      http.get('/api/events', () =>
        HttpResponse.json({
          events: [],
          yearSummary: {
            ...summary,
            eventCount: 3,
            producerCounts: {
              partners: [
                { partnerId: partnerA().id, quarters: [1, 0, 0, 0], total: 1 },
                { partnerId: 'ffffffff-ffff-4fff-8fff-ffffffffffff', quarters: [0, 2, 0, 0], total: 2 },
              ],
              quarterTotals: [1, 2, 0, 0],
              grandTotal: 3,
            },
          },
        }),
      ),
    );
    renderApp('/gigs');
    await screen.findByRole('table', { name: 'Tuottajat' });
    expect(cells()).toEqual([
      ['Tuottaja', 'Q1', 'Q2', 'Q3', 'Q4', 'Yhteensä'],
      ['Partner A', '1', '0', '0', '0', '1'],
      ['–', '0', '2', '0', '0', '2'],
      ['Yhteensä', '1', '2', '0', '0', '3'],
    ]);
  });
});
