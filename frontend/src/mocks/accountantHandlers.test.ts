// Mock backend for the accountant role (api-contract "Accountant role", TASK-204). Synthetic data
// only: "Accountant A" (accountant@example.com), Partner A…C, Person 1…9.
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import {
  costLinesApi,
  eventsApi,
  hoursApi,
  invoiceRowsApi,
  meApi,
  myEventsApi,
  peopleApi,
  purchaseOrdersApi,
  referenceApi,
  tasksApi,
} from '../api/endpoints';
import { addMockEvent, mockLine, partnerA, person, staffMockEvent, TEST_YEAR } from '../test/eventFixtures';
import { clearPurchaseOrders } from '../test/purchaseOrderFixtures';
import { ACCOUNTANT_EMAIL, signInMock } from '../test/renderApp';
import { accountantMayCall } from './accountantGuard';
import { db } from './data';
import { addInvoiceRow } from './eventStore';

const accountant = () => db.partners.find((p) => p.role === 'ACCOUNTANT')!;

async function apiError(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('accountant allowlist (mock)', () => {
  it('knows the allowed routes', () => {
    expect(accountantMayCall('POST', '/api/auth/logout')).toBe(true);
    expect(accountantMayCall('GET', '/api/me')).toBe(true);
    expect(accountantMayCall('PATCH', '/api/me')).toBe(true);
    expect(accountantMayCall('GET', '/api/reference')).toBe(true);
    expect(accountantMayCall('GET', '/api/invoice-rows')).toBe(true);
    expect(accountantMayCall('PATCH', '/api/invoice-rows/x')).toBe(true);
    expect(accountantMayCall('DELETE', '/api/invoice-rows/x')).toBe(false);
    expect(accountantMayCall('POST', '/api/purchase-orders/x/pay')).toBe(true);
    expect(accountantMayCall('GET', '/api/people')).toBe(true);
    expect(accountantMayCall('GET', '/api/people/x/po-eligible-lines')).toBe(true);
    expect(accountantMayCall('GET', '/api/people/x/cost-lines')).toBe(false);
    expect(accountantMayCall('GET', '/api/events')).toBe(false);
    expect(accountantMayCall('GET', '/api/me/events')).toBe(false);
  });

  it('the seeded accountant signs in; the session is an ACCOUNTANT', async () => {
    signInMock(ACCOUNTANT_EMAIL);
    expect(await meApi.get()).toMatchObject({ name: 'Accountant A', role: 'ACCOUNTANT', active: true });
    // Reference data lists every sign-in user (names resolve), with roles.
    const ref = await referenceApi.get();
    expect(ref.partners.find((p) => p.id === accountant().id)).toMatchObject({ role: 'ACCOUNTANT' });
    expect(ref.partners.find((p) => p.id === partnerA().id)).toMatchObject({ role: 'PARTNER' });
  });

  it('403 FORBIDDEN on everything outside the allowlist, before validation', async () => {
    signInMock(ACCOUNTANT_EMAIL);
    const event = addMockEvent();
    for (const call of [
      eventsApi.list({ year: TEST_YEAR }),
      eventsApi.get(event.id),
      eventsApi.update(event.id, { venue: '' }),
      myEventsApi.list(),
      tasksApi.list(),
      hoursApi.list(TEST_YEAR),
      peopleApi.costLines(person('Person 1').id),
      peopleApi.update(person('Person 1').id, { name: '' }),
      costLinesApi.pay(mockLine(event, 'OFFICE').id),
    ]) {
      const error = await apiError(call);
      expect([error.status, error.code]).toEqual([403, 'FORBIDDEN']);
    }
  });

  it('allowed: invoice rows (PATCH status only), people, PO create / pay / unpay / cancel', async () => {
    clearPurchaseOrders();
    const event = addMockEvent({ venue: 'Venue X' });
    staffMockEvent(event, ['Person 1']);
    const row = addInvoiceRow(db.events, event, { description: 'Lasku', amountCents: 100, status: 'NOT_SENT' }, partnerA().id);
    signInMock(ACCOUNTANT_EMAIL);

    expect((await invoiceRowsApi.list()).map((r) => r.id)).toContain(row.id);
    const updated = await invoiceRowsApi.update(row.id, { status: 'SENT' });
    expect(updated.invoiceRows.find((r) => r.id === row.id)).toMatchObject({ status: 'SENT', statusBy: accountant().id });
    const other = await apiError(invoiceRowsApi.update(row.id, { status: 'NOT_SENT', description: 'x' }));
    expect([other.status, other.code]).toEqual([403, 'FORBIDDEN']);
    expect((await apiError(invoiceRowsApi.remove(row.id))).status).toBe(403);

    expect((await peopleApi.list('all')).length).toBeGreaterThan(0);
    const eligible = await peopleApi.poEligibleLines(person('Person 1').id);
    const po = await purchaseOrdersApi.create({ personId: person('Person 1').id, costLineIds: [eligible[0]!.costLineId] });
    expect((await purchaseOrdersApi.pay(po.id)).paidBy).toBe(accountant().id);
    expect((await purchaseOrdersApi.unpay(po.id)).status).toBe('OPEN');
    expect((await purchaseOrdersApi.cancel(po.id, { reason: 'Wrong fee.' })).cancelledBy).toBe(accountant().id);
  });

  it('partners are unaffected', async () => {
    signInMock();
    expect((await eventsApi.list({ year: TEST_YEAR })).events).toBeDefined();
  });
});

describe('partner role (mock): PUT …/partner role, 409s, "partner" = PARTNER role', () => {
  beforeEach(() => {
    signInMock();
  });

  it('PUT grants and changes the role; default PARTNER; other value → 400 role INVALID_VALUE', async () => {
    const id = person('Person 1').id;
    const made = await peopleApi.setPartner(id, { email: 'person.1@example.com', role: 'ACCOUNTANT' });
    expect(made.partner).toMatchObject({ active: true, role: 'ACCOUNTANT' });
    const changed = await peopleApi.setPartner(id, { email: 'person.1@example.com', role: 'PARTNER' });
    expect(changed.partner?.role).toBe('PARTNER');
    const bad = await apiError(peopleApi.setPartner(id, { email: 'person.1@example.com', role: 'BOSS' as never }));
    expect(bad.fields).toEqual({ role: 'INVALID_VALUE' });
    const defaulted = await peopleApi.setPartner(person('Person 2').id, { email: 'person.2@example.com' });
    expect(defaulted.partner?.role).toBe('PARTNER');
  });

  // LAST_PARTNER can't happen while the caller is an active PARTNER other than the target (and an
  // accountant may not call this endpoint); the mock checks it anyway. The UI text is tested with
  // server.use (PartnerRole.test.tsx).
  it('own role → 409 CANNOT_REMOVE_SELF; an unchanged own role is just an email save', async () => {
    const self = await apiError(
      peopleApi.setPartner(partnerA().personId, { email: partnerA().email, role: 'ACCOUNTANT' }),
    );
    expect([self.status, self.code]).toEqual([409, 'CANNOT_REMOVE_SELF']);
    const same = await peopleApi.setPartner(partnerA().personId, { email: partnerA().email, role: 'PARTNER' });
    expect(same.partner?.role).toBe('PARTNER');
  });

  it('DELETE: LAST_PARTNER counts only active PARTNER-role users; accountants can be removed', async () => {
    const removed = await peopleApi.removePartner(accountant().personId);
    expect(removed.partner).toMatchObject({ active: false, role: 'ACCOUNTANT' });
  });

  it('?partner=true lists active PARTNER-role users only', async () => {
    const names = (await peopleApi.list('true', 'true')).map((p) => p.name);
    expect(names).toEqual(['Partner A', 'Partner B', 'Partner C']);
    expect((await peopleApi.list('all')).find((p) => p.name === 'Accountant A')!.partner).toMatchObject({
      role: 'ACCOUNTANT',
      active: true,
    });
  });

  it('accountants are not sellers, producers, task owners, hours rows, producer rows or SALES people', async () => {
    const event = addMockEvent({ startDate: `${TEST_YEAR}-02-01` });
    const sellerError = await apiError(eventsApi.update(event.id, { sellerId: accountant().id }));
    expect(sellerError.fields.sellerId).toBe('UNKNOWN_REFERENCE');
    const ownerError = await apiError(tasksApi.create({ title: 'Task 1', ownerId: accountant().id }));
    expect(ownerError.status).toBe(400);
    const totals = await hoursApi.totals(TEST_YEAR);
    expect(totals.partners.map((p) => p.partnerId)).not.toContain(accountant().id);
    const list = await eventsApi.list({ year: TEST_YEAR });
    expect(list.yearSummary.producerCounts.partners.map((p) => p.partnerId)).not.toContain(accountant().id);
    const sales = await apiError(
      costLinesApi.update(mockLine(event, 'SALES').id, { personId: accountant().personId }),
    );
    expect(sales.fields.personId).toBe('NOT_PARTNER');
  });
});
