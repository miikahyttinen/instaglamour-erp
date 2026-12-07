// "Partner" means role PARTNER (api-contract "Accountant role", TASK-204): partner choices and
// filters never offer an accountant, but an accountant's id still shows as a name. Synthetic data.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Partner, Person } from '../api/types';
import { selectablePeople } from '../features/events/personOptions';
import { isAccountantPerson, isPartner } from '../features/people/partnerRules';
import { DESKTOP_QUERY, TABLET_QUERY } from '../lib/useMediaQuery';
import { db } from '../mocks/data';
import { addMockEvent, partnerA, TEST_YEAR } from '../test/eventFixtures';
import { installMatchMedia } from '../test/matchMedia';
import { addMockPurchaseOrder, clearPurchaseOrders } from '../test/purchaseOrderFixtures';
import { payPurchaseOrder } from '../mocks/purchaseOrderStore';
import { renderApp, signInMock } from '../test/renderApp';
import { activePartners, isAccountant, partnerOptions, partnerRoleUsers } from './partners';

const user = (id: string, name: string, role: Partner['role'] | undefined, active = true): Partner =>
  ({
    id,
    personId: `${id}-person`,
    name,
    email: `${id}@example.com`,
    language: 'fi',
    selectedYear: 2026,
    active,
    ...(role ? { role } : {}),
  }) as Partner;

const optionNames = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((o) => o.textContent);
const accountant = () => db.partners.find((p) => p.role === 'ACCOUNTANT')!;

describe('partner helpers and roles', () => {
  const list = [
    user('a', 'Partner A', 'PARTNER'),
    user('acc', 'Accountant A', 'ACCOUNTANT'),
    user('old', 'Partner B', 'PARTNER', false),
    user('legacy', 'Partner C', undefined), // older backend without `role` = PARTNER
  ];

  it('activePartners / partnerOptions offer only active PARTNER-role users', () => {
    expect(activePartners(list).map((p) => p.id)).toEqual(['a', 'legacy']);
    expect(partnerOptions(list).map((o) => o.label)).toEqual(['Partner A', 'Partner C']);
    expect(partnerRoleUsers(list).map((p) => p.id)).toEqual(['a', 'old', 'legacy']);
    expect(isAccountant(list[1])).toBe(true);
    expect(isAccountant(list[3])).toBe(false);
    expect(isAccountant(null)).toBe(false);
  });

  it("an accountant's id still resolves to the name when it is the current value", () => {
    expect(partnerOptions(list, 'acc')[0]).toEqual({ value: 'acc', label: 'Accountant A' });
  });

  it('people: accountants are not partners (SALES / PRODUCTION pickers)', () => {
    const person = (id: string, partner: Person['partner']): Person => ({
      id,
      name: id,
      active: true,
      partner,
      roles: [],
      eventCount: 0,
    });
    const p = person('P', { id: 'a', email: 'a@example.com', active: true, role: 'PARTNER', color: null });
    const acc = person('Acc', { id: 'acc', email: 'acc@example.com', active: true, role: 'ACCOUNTANT', color: null });
    expect(isPartner(p)).toBe(true);
    expect(isPartner(acc)).toBe(false);
    expect(isAccountantPerson(acc)).toBe(true);
    expect(selectablePeople([p, acc], null, 'SALES').map((x) => x.id)).toEqual(['P']);
    expect(selectablePeople([p, acc], null, 'OFFICE').map((x) => x.id)).toEqual(['P', 'Acc']);
    // An existing line keeps its person (existing data stays visible).
    expect(selectablePeople([p, acc], 'Acc', 'SALES').map((x) => x.id)).toEqual(['P', 'Acc']);
  });
});

describe('partner choices in the app never offer the accountant', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  it('new gig: seller and producer', async () => {
    renderApp('/gigs/new');
    for (const name of ['Myyjä', 'Tuottaja']) {
      const select = await screen.findByRole('combobox', { name });
      await within(select).findByRole('option', { name: 'Partner B' });
      expect(optionNames(select)).not.toContain('Accountant A');
    }
  });

  it('gig page: SALES / PRODUCTION person pickers', async () => {
    const event = addMockEvent();
    renderApp(`/gigs/${event.id}`);
    const costs = await screen.findByRole('table', { name: 'Kulut ja miehitys' });
    const picker = within(within(costs).getByRole('rowgroup', { name: 'Myynti' })).getByRole('combobox', {
      name: 'Henkilö: Myynti',
    });
    await within(picker).findByRole('option', { name: 'Partner B' });
    expect(optionNames(picker)).not.toContain('Accountant A');
  });

  it('hours totals: the partner filter', async () => {
    renderApp('/hours/totals');
    const select = await screen.findByRole('combobox', { name: 'Osakas' });
    await waitFor(() => expect(select).toBeEnabled());
    expect(optionNames(select)).toEqual(['Kaikki', 'Partner A', 'Partner B', 'Partner C']);
  });

  it('new task: owner', async () => {
    const { user: u } = renderApp('/tasks');
    await u.click(await screen.findByRole('button', { name: 'Lisää tehtävä' }));
    const form = screen.getByRole('button', { name: 'Tallenna' }).closest('form')!;
    expect(optionNames(within(form).getByLabelText('Vastuuhenkilö'))).not.toContain('Accountant A');
  });

  it('a PO paid by the accountant shows the name in the log and on the PO page', async () => {
    clearPurchaseOrders();
    const { po } = addMockPurchaseOrder();
    const stored = db.freelancer.purchaseOrders.find((p) => p.id === po.id)!;
    payPurchaseOrder(db.freelancer, db.events, stored, accountant().id, new Date().toISOString());
    installMatchMedia({ [DESKTOP_QUERY]: true, [TABLET_QUERY]: true });
    renderApp(`/purchase-orders/${po.id}`);
    const history = await screen.findByRole('table', { name: 'Historia' });
    await waitFor(() => expect(history).toHaveTextContent('Accountant A'));
    expect(partnerA().role).toBe('PARTNER');
  });
});
