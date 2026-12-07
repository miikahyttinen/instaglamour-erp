// A sample of pages that show partner names as badges (api-contract "Partner colour badges",
// TASK-205). Synthetic partners: A = BLUE, B = GREEN, C = PINK, Accountant A = null (neutral).
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DESKTOP_QUERY, TABLET_QUERY, WIDE_QUERY } from '../lib/useMediaQuery';
import { addMockClient, addMockEvent, partnerA, partnerB, TEST_YEAR } from '../test/eventFixtures';
import { installMatchMedia } from '../test/matchMedia';
import { addMockOffer } from '../test/offerFixtures';
import { addMockPurchaseOrder, clearPurchaseOrders } from '../test/purchaseOrderFixtures';
import { renderApp, signInMock } from '../test/renderApp';

const WIDE = { [TABLET_QUERY]: true, [DESKTOP_QUERY]: true, [WIDE_QUERY]: true };
const badge = (scope: HTMLElement, name: string) => within(scope).getByText(name, { selector: '.partner-badge' });
/** The inline partner select in a cell (TASK-206): its field carries the badge colour class. */
const partnerField = (scope: HTMLElement) => within(scope).getByRole('combobox').closest('.inline-field')!;

describe('partner badges on pages (TASK-205)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  it('event list: seller and producer selects and the Tuottajat rows are in the partner colour', async () => {
    addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01`, sellerId: partnerA().id, producerId: partnerB().id });
    installMatchMedia(WIDE);
    renderApp('/gigs');
    const table = await screen.findByRole('table', { name: 'Keikkalista' });
    const row = (await within(table).findByRole('link', { name: /Venue X/ })).closest('tr')!;
    const cell = (label: string) => row.querySelector<HTMLElement>(`td[data-label="${label}"]`)!;
    // TASK-206: the cells are inline partner selects drawn as the badge.
    expect(within(cell('Myyjä')).getByRole('combobox')).toHaveDisplayValue('Partner A');
    expect(partnerField(cell('Myyjä'))).toHaveClass('partner-select', 'partner-badge-blue');
    expect(partnerField(cell('Tuottaja'))).toHaveClass('partner-select', 'partner-badge-green');
    // Sort and filter still use the names: the filter popover lists plain names.
    const producers = screen.getByRole('table', { name: 'Tuottajat' });
    expect(badge(producers, 'Partner A')).toHaveClass('partner-badge-blue');
    expect(badge(producers, 'Partner C')).toHaveClass('partner-badge-pink');
    // The totals row is not a partner.
    expect(within(producers).getByRole('rowheader', { name: 'Yhteensä' }).querySelector('.partner-badge')).toBeNull();
  });

  it('a partner with no colour is neutral grey; colours follow the data, not the name', async () => {
    partnerA().color = null;
    partnerB().color = 'PURPLE';
    addMockEvent({ venue: 'Venue X', startDate: `${TEST_YEAR}-05-01`, sellerId: partnerA().id, producerId: partnerB().id });
    installMatchMedia(WIDE);
    renderApp('/gigs');
    const table = await screen.findByRole('table', { name: 'Keikkalista' });
    const row = (await within(table).findByRole('link', { name: /Venue X/ })).closest('tr')!;
    const cell = (label: string) => row.querySelector<HTMLElement>(`td[data-label="${label}"]`)!;
    expect(partnerField(cell('Myyjä')).className).not.toMatch(/partner-badge-/);
    expect(partnerField(cell('Myyjä'))).toHaveClass('partner-select');
    expect(partnerField(cell('Tuottaja'))).toHaveClass('partner-badge-purple');
  });

  it('offer list: seller select in the partner colour', async () => {
    signInMock().selectedYear = TEST_YEAR - 10;
    const client = addMockClient('Client X');
    addMockOffer({ clientId: client.id, eventName: 'Offer X', sellerId: partnerB().id });
    installMatchMedia(WIDE);
    renderApp('/offers');
    const table = await screen.findByRole('table', { name: 'Tarjoukset' });
    const row = (await within(table).findByText('Client X')).closest('tr')!;
    const seller = row.querySelector<HTMLElement>('td[data-label="Myyjä"]')!;
    expect(within(seller).getByRole('combobox')).toHaveDisplayValue('Partner B');
    expect(partnerField(seller)).toHaveClass('partner-select', 'partner-badge-green');
  });

  it('event page: seller / producer selects drawn in the partner colour, history actor badge', async () => {
    const event = addMockEvent({ venue: 'Venue X', sellerId: partnerA().id, producerId: partnerB().id });
    installMatchMedia(WIDE);
    const { user } = renderApp(`/gigs/${event.id}`);
    const seller = await screen.findByRole('combobox', { name: 'Myyjä' });
    expect(seller.closest('.inline-field')).toHaveClass('partner-select', 'partner-badge-blue');
    expect(screen.getByRole('combobox', { name: 'Tuottaja' }).closest('.inline-field')).toHaveClass('partner-badge-green');
    // Options stay plain text.
    expect(seller.querySelector('.partner-badge')).toBeNull();

    await user.selectOptions(seller, 'Partner C');
    await waitFor(() => expect(seller.closest('.inline-field')).toHaveClass('partner-badge-pink'));
    const history = await screen.findByRole('list', { name: 'Muutoshistoria' });
    const first = await waitFor(() => {
      const item = within(history).getAllByRole('listitem')[0]!;
      expect(item).toHaveTextContent('Myyjä: Partner A → Partner C');
      return item;
    });
    // Actor (Partner A, signed in) and both values of the change line are badges.
    expect([...first.querySelectorAll('.partner-badge')].map((b) => b.textContent)).toEqual([
      'Partner A',
      'Partner A',
      'Partner C',
    ]);
  });

  it('hours totals: the partner column is a badge', async () => {
    installMatchMedia(WIDE);
    signInMock().selectedYear = new Date().getFullYear();
    renderApp('/hours/totals');
    const table = await screen.findByRole('table', { name: `Tuntikirjaukset ${new Date().getFullYear()}` });
    await waitFor(() => expect(table.querySelectorAll('td.hours-col-partner .partner-badge').length).toBeGreaterThan(0));
    const colours = new Set(
      [...table.querySelectorAll<HTMLElement>('td.hours-col-partner .partner-badge')].map((b) => `${b.textContent}:${b.dataset.partnerColor}`),
    );
    expect(colours).toContain('Partner A:BLUE');
    expect(colours).toContain('Partner B:GREEN');
  });

  it('people list: partners and accountants as badges (link inside), other people plain', async () => {
    installMatchMedia(WIDE);
    renderApp('/people');
    const table = await screen.findByRole('table', { name: 'Henkilöt' });
    const link = (name: string) => within(table).getByRole('link', { name });
    await waitFor(() => expect(link('Partner A').closest('.partner-badge')).toHaveClass('partner-badge-blue'));
    expect(link('Accountant A').closest('.partner-badge')).toHaveAttribute('data-partner-color', 'NONE');
    expect(link('Person 1').closest('.partner-badge')).toBeNull();
  });

  it('tasks: the owner select is drawn in the owner colour', async () => {
    renderApp('/tasks');
    await screen.findByDisplayValue('Task 1');
    const owner = screen.getAllByLabelText('Vastuuhenkilö')[0]!;
    expect(owner).toHaveDisplayValue('Partner A');
    expect(owner.closest('.inline-field')).toHaveClass('partner-select', 'partner-badge-blue', 'task-owner');
  });

  it('purchase order page: "paid" line and history actor are badges', async () => {
    clearPurchaseOrders();
    installMatchMedia(WIDE);
    const { po } = addMockPurchaseOrder();
    const { user } = renderApp(`/purchase-orders/${po.id}`);
    await screen.findByRole('heading', { level: 1, name: po.number });
    await user.click(screen.getByRole('button', { name: 'Merkitse maksetuksi' }));
    const facts = await waitFor(() => {
      const dd = [...document.querySelectorAll('.po-facts dd')].find((d) => d.querySelector('.partner-badge'));
      expect(dd).toBeDefined();
      return dd as HTMLElement;
    });
    expect(badge(facts, 'Partner A')).toHaveClass('partner-badge-blue');
    const history = screen.getByRole('table', { name: 'Historia' });
    await waitFor(() => expect(within(history).getAllByText('Partner A', { selector: '.partner-badge' }).length).toBeGreaterThan(0));
  });
});
