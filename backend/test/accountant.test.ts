/**
 * Accountant role (docs/api-contract.md "Accountant role", 2026-12-06; TASK-064): Partner.role in the
 * DTOs, role grant/change rules, the server-side allowlist, invoice-row status-only PATCH, purchase
 * orders as an accountant, and "partner means role PARTNER" in business logic. Synthetic data only
 * (BR-090); money is 1000 or multiples of 10000 cents.
 */
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSeed, readSeedFile } from '../seed/load.js';
import { validateSeed } from '../seed/schema.js';
import { grantPartner, revokePartner } from '../src/partners/store.js';
import { call, createEvent, eventBody, startSession, UNKNOWN_ID, type Json, type Session } from './eventFixtures.js';
import { closeTestDb, login, resetDb, testDb } from './helpers.js';

let s: Session; // signed in as Partner A; partners A, B, C; people 1–3
let acc: Session; // signed in as Accountant A
let accountant: { id: string; personId: string };

const ACCOUNTANT_EMAIL = 'accountant@example.com';

beforeEach(async () => {
  await resetDb();
  s = await startSession();
  accountant = await testDb().partner.create({
    data: { email: ACCOUNTANT_EMAIL, role: 'ACCOUNTANT', person: { create: { name: 'Accountant A' } } },
  });
  acc = { ...s, cookie: await login(s.app, ACCOUNTANT_EMAIL) };
});
afterEach(async () => {
  await s.app.close();
});
afterAll(closeTestDb);

const putPartner = (personId: string, payload: unknown, session: Session = s) =>
  call(session, 'PUT', `/api/people/${personId}/partner`, payload);

const lineOf = (event: Json, type: string): Json => event.costLines.find((l: Json) => l.type === type);

/** An event (Template A) with Person 1 on VOC and one NOT_SENT invoice row; returns the event and the row. */
async function eventWithRow(): Promise<{ event: Json; row: Json }> {
  const created = await createEvent(s, { startDate: '2026-01-10' });
  await call(s, 'PATCH', `/api/cost-lines/${lineOf(created, 'VOC').id}`, { personId: s.world.p1.id });
  const res = await call(s, 'POST', `/api/events/${created.id}/invoice-rows`, { description: 'Invoice 1', amountCents: 10000 });
  expect(res.statusCode).toBe(200);
  const event = res.json();
  return { event, row: event.invoiceRows[0] };
}

const expectForbidden = (res: { statusCode: number; json: () => Json }) => {
  expect(res.statusCode).toBe(403);
  expect(res.json().error.code).toBe('FORBIDDEN');
};

// ======================================================================== DTOs
describe('role in Partner and Person DTOs', () => {
  it('GET /api/me, /api/reference.partners (all sign-in users) and Person.partner carry the role', async () => {
    const me = await call(acc, 'GET', '/api/me');
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ id: accountant.id, name: 'Accountant A', email: ACCOUNTANT_EMAIL, role: 'ACCOUNTANT', active: true });
    expect((await call(s, 'GET', '/api/me')).json().role).toBe('PARTNER');

    const ref = (await call(s, 'GET', '/api/reference')).json<{ partners: { name: string; role: string }[] }>();
    expect(ref.partners.map((p) => [p.name, p.role])).toEqual([
      ['Accountant A', 'ACCOUNTANT'],
      ['Partner A', 'PARTNER'],
      ['Partner B', 'PARTNER'],
      ['Partner C', 'PARTNER'],
    ]);

    const people = (await call(s, 'GET', '/api/people')).json<Json[]>();
    expect(people.find((p) => p.name === 'Accountant A').partner).toEqual({
      id: accountant.id,
      email: ACCOUNTANT_EMAIL,
      active: true,
      role: 'ACCOUNTANT',
      color: null,
    });
    expect(people.find((p) => p.name === 'Partner A').partner.role).toBe('PARTNER');
  });

  it('GET /api/people?partner=true lists only active PARTNER-role users; accountants are partner=false', async () => {
    const names = async (q: string) => (await call(s, 'GET', `/api/people${q}`)).json<{ name: string }[]>().map((p) => p.name);
    expect(await names('?partner=true')).toEqual(['Partner A', 'Partner B', 'Partner C']);
    expect(await names('?partner=false')).toEqual(['Accountant A', 'Person 1', 'Person 2', 'Person 3']);
  });
});

// ======================================================================== PUT role
describe('PUT /api/people/{id}/partner with role', () => {
  it('grants an accountant (who can sign in) and defaults to PARTNER', async () => {
    const res = await putPartner(s.world.p1.id, { email: 'person.one@example.com', role: 'ACCOUNTANT' });
    expect(res.statusCode).toBe(200);
    expect(res.json().partner).toEqual({ id: expect.any(String), email: 'person.one@example.com', active: true, role: 'ACCOUNTANT', color: null });
    const cookie = await login(s.app, 'person.one@example.com');
    expect((await call({ ...s, cookie }, 'GET', '/api/me')).json().role).toBe('ACCOUNTANT');

    const def = await putPartner(s.world.p2.id, { email: 'person.two@example.com' });
    expect(def.json().partner.role).toBe('PARTNER');
  });

  it('role other than PARTNER/ACCOUNTANT → 400 role: INVALID_VALUE; nothing written', async () => {
    for (const role of ['ADMIN', 'partner', 1, null]) {
      const res = await putPartner(s.world.p1.id, { email: 'person.one@example.com', role });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.fields).toEqual({ role: 'INVALID_VALUE' });
    }
    expect(await testDb().partner.count({ where: { personId: s.world.p1.id } })).toBe(0);
  });

  it('changes the role of an existing partner both ways; applies to its existing sessions at once', async () => {
    const bCookie = await login(s.app, 'partner.b@example.com');
    const b: Session = { ...s, cookie: bCookie };
    expect((await call(b, 'GET', '/api/events?year=2026')).statusCode).toBe(200);

    const res = await putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'ACCOUNTANT' });
    expect(res.statusCode).toBe(200);
    expect(res.json().partner).toEqual({ id: s.world.b.id, email: 'partner.b@example.com', active: true, role: 'ACCOUNTANT', color: null });
    expectForbidden(await call(b, 'GET', '/api/events?year=2026'));
    expect((await call(b, 'GET', '/api/me')).json().role).toBe('ACCOUNTANT');

    const back = await putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'PARTNER' });
    expect(back.json().partner.role).toBe('PARTNER');
    expect((await call(b, 'GET', '/api/events?year=2026')).statusCode).toBe(200);
  });

  it('re-granting a removed partner sets the given role', async () => {
    await call(s, 'DELETE', `/api/people/${s.world.c.personId}/partner`);
    const res = await putPartner(s.world.c.personId, { email: 'partner.c@example.com', role: 'ACCOUNTANT' });
    expect(res.json().partner).toEqual({ id: s.world.c.id, email: 'partner.c@example.com', active: true, role: 'ACCOUNTANT', color: null });
  });

  it('changing your own role → 409 CANNOT_REMOVE_SELF; the same role is a no-op', async () => {
    const res = await putPartner(s.world.a.personId, { email: 'partner.a@example.com', role: 'ACCOUNTANT' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CANNOT_REMOVE_SELF');
    expect((await testDb().partner.findUniqueOrThrow({ where: { id: s.world.a.id } })).role).toBe('PARTNER');
    expect((await putPartner(s.world.a.personId, { email: 'partner.a@example.com' })).statusCode).toBe(200);
  });

  it('making the last active PARTNER an accountant → 409 LAST_PARTNER (accountants do not count)', async () => {
    // Only reachable when the actor itself is no longer a partner (a concurrent change); exercise the guard directly.
    await testDb().partner.updateMany({ where: { id: { in: [s.world.b.id, s.world.c.id] } }, data: { active: false } });
    await expect(
      grantPartner(testDb(), {
        personId: s.world.a.personId,
        email: 'partner.a@example.com',
        role: 'ACCOUNTANT',
        actorId: accountant.id,
        keepTokenHash: null,
      }),
    ).rejects.toMatchObject({ code: 'LAST_PARTNER' });
    expect((await testDb().partner.findUniqueOrThrow({ where: { id: s.world.a.id } })).role).toBe('PARTNER');
  });

  it('two partners demoting each other at the same time: exactly one succeeds, one PARTNER stays', async () => {
    await testDb().partner.update({ where: { id: s.world.c.id }, data: { active: false } });
    for (let round = 0; round < 5; round++) {
      await testDb().partner.updateMany({ where: { id: { in: [s.world.a.id, s.world.b.id] } }, data: { role: 'PARTNER' } });
      const aCookie = await login(s.app, 'partner.a@example.com');
      const bCookie = await login(s.app, 'partner.b@example.com');
      const [r1, r2] = await Promise.all([
        putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'ACCOUNTANT' }, { ...s, cookie: aCookie }),
        putPartner(s.world.a.personId, { email: 'partner.a@example.com', role: 'ACCOUNTANT' }, { ...s, cookie: bCookie }),
      ]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 409]);
      expect((r1.statusCode === 409 ? r1 : r2).json().error.code).toBe('LAST_PARTNER');
      expect(await testDb().partner.count({ where: { active: true, role: 'PARTNER' } })).toBe(1);
    }
  });

  it('DELETE: LAST_PARTNER counts active PARTNER-role rows only; removing an accountant is fine', async () => {
    // Active: A (PARTNER) + the accountant. Removing A would leave no partner even though 2 rows are active.
    await testDb().partner.updateMany({ where: { id: { in: [s.world.b.id, s.world.c.id] } }, data: { active: false } });
    await expect(revokePartner(testDb(), { personId: s.world.a.personId, actorId: accountant.id })).rejects.toMatchObject({
      code: 'LAST_PARTNER',
    });
    const res = await call(s, 'DELETE', `/api/people/${accountant.personId}/partner`);
    expect(res.statusCode).toBe(200);
    expect(res.json().partner).toEqual({ id: accountant.id, email: ACCOUNTANT_EMAIL, active: false, role: 'ACCOUNTANT', color: null });
    expect((await call(acc, 'GET', '/api/me')).statusCode).toBe(401);
  });
});

// ======================================================================== allowlist
describe('accountant allowlist', () => {
  it('allowed routes answer normally', async () => {
    const { event, row } = await eventWithRow();
    const allowed: [Parameters<typeof call>[1], string, unknown?][] = [
      ['GET', '/api/me'],
      ['PATCH', '/api/me', { language: 'en' }],
      ['GET', '/api/reference'],
      ['GET', '/api/invoice-rows'],
      ['PATCH', `/api/invoice-rows/${row.id}`, { status: 'SENT' }],
      ['GET', '/api/purchase-orders'],
      ['GET', '/api/purchase-orders/events'],
      ['GET', '/api/people'],
      ['GET', '/api/people?partner=true&active=all'],
      ['GET', `/api/people/${s.world.p1.id}/po-eligible-lines`],
      ['GET', `/api/people/${s.world.p1.id}/po-eligible-lines?eventId=${event.id}`],
    ];
    for (const [method, url, payload] of allowed) {
      const res = await call(acc, method, url, payload);
      expect(res.statusCode, `${method} ${url}`).toBe(200);
    }
    // Errors of allowed routes are the usual ones.
    expect((await call(acc, 'GET', `/api/purchase-orders/${UNKNOWN_ID}`)).statusCode).toBe(404);
    expect((await call(acc, 'PATCH', `/api/invoice-rows/${UNKNOWN_ID}`, { status: 'SENT' })).statusCode).toBe(404);
    // Sign-out works (/api/auth/*).
    expect((await call(acc, 'POST', '/api/auth/logout')).statusCode).toBeLessThan(300);
  });

  it('everything else → 403 FORBIDDEN, checked before validation and existence', async () => {
    const { event, row } = await eventWithRow();
    const forbidden: [Parameters<typeof call>[1], string, unknown?][] = [
      ['GET', '/api/events?year=2026'],
      ['GET', '/api/events'], // missing year: still 403, not 400
      ['GET', `/api/events/${event.id}`],
      ['GET', `/api/events/${UNKNOWN_ID}`], // unknown id: 403, not 404
      ['GET', `/api/events/${event.id}/history`],
      ['POST', '/api/events', { nonsense: true }],
      ['PATCH', `/api/events/${event.id}`, { venue: 'Venue Y' }],
      ['POST', `/api/events/${event.id}/invoice-rows`, { description: 'Invoice 2', amountCents: 10000 }],
      ['DELETE', `/api/invoice-rows/${row.id}`],
      ['PATCH', `/api/cost-lines/${lineOf(event, 'VOC').id}`, { budgetedCents: 10000 }],
      ['GET', '/api/years/2026'],
      ['GET', '/api/me/events'],
      ['GET', '/api/me/offers'],
      ['PATCH', `/api/people/${s.world.p1.id}`, { name: 'Person X' }],
      ['POST', '/api/people', { name: 'Person X' }],
      ['GET', `/api/people/${s.world.p1.id}/cost-lines`],
      ['PUT', `/api/people/${s.world.p1.id}/partner`, { email: 'person.one@example.com' }],
      ['DELETE', `/api/people/${s.world.b.personId}/partner`],
      ['GET', `/api/people/${s.world.p1.id}/freelancer-link`],
      ['POST', `/api/people/${s.world.p1.id}/freelancer-link/regenerate`],
      ['GET', '/api/offers?year=2026'],
      ['GET', '/api/tasks'],
      ['POST', '/api/tasks', { title: 'Task 1' }],
      ['GET', '/api/hours?year=2026'],
      ['GET', '/api/hours/totals?year=2026'],
      ['POST', '/api/hours', { date: '2026-03-02', comment: 'Work', hours: 1 }],
      ['GET', '/api/budget?year=2026'],
      ['GET', '/api/clients'],
      ['GET', '/api/lineup-templates'],
      ['GET', '/api/references'],
      ['GET', '/api/settings/parameters'],
      ['GET', '/api/import/runs'],
    ];
    for (const [method, url, payload] of forbidden) {
      const res = await call(acc, method, url, payload);
      expect(res.statusCode, `${method} ${url}`).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
    // HEAD of a forbidden GET is forbidden too.
    expect((await s.app.inject({ method: 'HEAD', url: '/api/events?year=2026', headers: { cookie: acc.cookie } })).statusCode).toBe(403);
    // Nothing was changed by the forbidden calls.
    expect(await testDb().invoiceRow.count()).toBe(1);
    expect((await testDb().event.findUniqueOrThrow({ where: { id: event.id } })).venue).toBe('Venue X');
  });

  it('unknown routes stay 404; no session stays 401; partners are unaffected', async () => {
    expect((await call(acc, 'GET', '/api/nothing-here')).statusCode).toBe(404);
    // GET /api/people/{id} is not a route: 404 for everyone.
    expect((await call(acc, 'GET', `/api/people/${s.world.p1.id}`)).statusCode).toBe(404);
    expect((await call(s, 'GET', `/api/people/${s.world.p1.id}`)).statusCode).toBe(404);
    expect((await s.app.inject({ method: 'GET', url: '/api/invoice-rows' })).statusCode).toBe(401);
    for (const url of ['/api/events?year=2026', '/api/years/2026', '/api/me/events', '/api/tasks', '/api/hours/totals?year=2026']) {
      expect((await call(s, 'GET', url)).statusCode, url).toBe(200);
    }
  });
});

// ======================================================================== invoice rows
describe('PATCH /api/invoice-rows/{id} as an accountant', () => {
  it('status only: changes it (statusBy = accountant, history logged like on the gig page)', async () => {
    const { event, row } = await eventWithRow();
    const res = await call(acc, 'PATCH', `/api/invoice-rows/${row.id}`, { status: 'SENT' });
    expect(res.statusCode).toBe(200);
    const stored = await testDb().invoiceRow.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored.status).toBe('SENT');
    expect(stored.statusById).toBe(accountant.id);
    const hist = await testDb().eventHistory.findMany({ where: { eventId: event.id, type: 'INVOICE_ROW_UPDATED' } });
    expect(hist).toHaveLength(1);
    expect(hist[0]!.partnerId).toBe(accountant.id);
  });

  it('any other key → 403 FORBIDDEN (also together with status); nothing changes', async () => {
    const { row } = await eventWithRow();
    for (const body of [
      { description: 'Invoice X' },
      { amountCents: 20000 },
      { status: 'SENT', description: 'Invoice X' },
      { status: 'SENT', amountCents: 20000 },
      { status: 'SENT', unknownKey: 1 },
    ]) {
      expectForbidden(await call(acc, 'PATCH', `/api/invoice-rows/${row.id}`, body));
    }
    const stored = await testDb().invoiceRow.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored).toMatchObject({ status: 'NOT_SENT', description: 'Invoice 1', amountCents: 10000 });
    // A partner may still change everything.
    expect((await call(s, 'PATCH', `/api/invoice-rows/${row.id}`, { description: 'Invoice X', amountCents: 20000 })).statusCode).toBe(200);
  });

  it('an invalid status is a normal 400', async () => {
    const { row } = await eventWithRow();
    const res = await call(acc, 'PATCH', `/api/invoice-rows/${row.id}`, { status: 'PAID' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.fields).toEqual({ status: 'INVALID_VALUE' });
  });
});

// ======================================================================== purchase orders
describe('purchase orders as an accountant', () => {
  it('create by hand, pay, unpay, cancel, read history: actions are recorded with the accountant id', async () => {
    const { event } = await eventWithRow();
    const voc = lineOf(event, 'VOC');

    const lines = (await call(acc, 'GET', `/api/people/${s.world.p1.id}/po-eligible-lines`)).json<{ costLineId: string }[]>();
    expect(lines.map((l) => l.costLineId)).toEqual([voc.id]);

    const created = await call(acc, 'POST', '/api/purchase-orders', { personId: s.world.p1.id, costLineIds: [voc.id] });
    expect(created.statusCode).toBe(201);
    const po = created.json();
    expect(po).toMatchObject({ personId: s.world.p1.id, status: 'OPEN', totalCents: 30000 });

    const paid = await call(acc, 'POST', `/api/purchase-orders/${po.id}/pay`);
    expect(paid.statusCode).toBe(200);
    expect(paid.json()).toMatchObject({ status: 'PAID', paidBy: accountant.id });
    expect((await testDb().costLine.findUniqueOrThrow({ where: { id: voc.id } })).paidById).toBe(accountant.id);

    const unpaid = await call(acc, 'POST', `/api/purchase-orders/${po.id}/unpay`);
    expect(unpaid.json()).toMatchObject({ status: 'OPEN', paidBy: null });

    const cancelled = await call(acc, 'POST', `/api/purchase-orders/${po.id}/cancel`, { reason: 'Reason 1' });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json()).toMatchObject({ status: 'CANCELLED', cancelledBy: accountant.id });

    expect((await call(acc, 'GET', `/api/purchase-orders/${po.id}`)).statusCode).toBe(200);
    const hist = await call(acc, 'GET', `/api/purchase-orders/${po.id}/history`);
    expect(hist.statusCode).toBe(200);
    expect(hist.json<{ type: string; partnerId: string }[]>().map((e) => [e.type, e.partnerId])).toEqual([
      ['CANCELLED', accountant.id],
      ['UNPAID', accountant.id],
      ['PAID', accountant.id],
      ['CREATED', accountant.id],
    ]);
    const list = await call(acc, 'GET', '/api/purchase-orders?year=2026');
    expect(list.json().purchaseOrders).toHaveLength(1);
  });
});

// ======================================================================== partner = role PARTNER
describe('accountants are never partners in business logic', () => {
  it('seller / producer of a new or changed event → 400 UNKNOWN_REFERENCE', async () => {
    const create = await call(s, 'POST', '/api/events', eventBody(s.world, { sellerId: accountant.id, producerId: accountant.id }));
    expect(create.statusCode).toBe(400);
    expect(create.json().error.fields).toEqual({ sellerId: 'UNKNOWN_REFERENCE', producerId: 'UNKNOWN_REFERENCE' });

    const event = await createEvent(s);
    const patch = await call(s, 'PATCH', `/api/events/${event.id}`, { sellerId: accountant.id, producerId: accountant.id });
    expect(patch.statusCode).toBe(400);
    expect(patch.json().error.fields).toEqual({ sellerId: 'UNKNOWN_REFERENCE', producerId: 'UNKNOWN_REFERENCE' });
  });

  it('a seller/producer made an accountant later is kept while unchanged', async () => {
    const event = await createEvent(s, { sellerId: s.world.b.id, producerId: s.world.b.id });
    await putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'ACCOUNTANT' });
    const res = await call(s, 'PATCH', `/api/events/${event.id}`, { sellerId: s.world.b.id, venue: 'Venue Y' });
    expect(res.statusCode).toBe(200);
  });

  it('task owner and offer seller → 400 UNKNOWN_REFERENCE', async () => {
    const task = await call(s, 'POST', '/api/tasks', { title: 'Task 1', ownerId: accountant.id });
    expect(task.statusCode).toBe(400);
    expect(task.json().error.fields).toEqual({ ownerId: 'UNKNOWN_REFERENCE' });
    const own = await call(s, 'POST', '/api/tasks', { title: 'Task 1' });
    const patched = await call(s, 'PATCH', `/api/tasks/${own.json().id}`, { ownerId: accountant.id });
    expect(patched.statusCode).toBe(400);
    expect(patched.json().error.fields).toEqual({ ownerId: 'UNKNOWN_REFERENCE' });

    const client = await testDb().client.create({ data: { name: 'Client A' } });
    const offer = await call(s, 'POST', '/api/offers', {
      clientId: client.id,
      eventName: 'Event 1',
      eventDate: '2099-11-14',
      venue: 'Venue X',
      sellerId: accountant.id,
    });
    expect(offer.statusCode).toBe(400);
    expect(offer.json().error.fields).toMatchObject({ sellerId: 'UNKNOWN_REFERENCE' });
  });

  it('SALES/PRODUCTION line with the accountant’s person → 400 personId: NOT_PARTNER', async () => {
    const event = await createEvent(s);
    const sales = await call(s, 'PATCH', `/api/cost-lines/${lineOf(event, 'SALES').id}`, { personId: accountant.personId });
    expect(sales.statusCode).toBe(400);
    expect(sales.json().error.fields).toEqual({ personId: 'NOT_PARTNER' });
    const added = await call(s, 'POST', `/api/events/${event.id}/cost-lines`, {
      type: 'PRODUCTION',
      personId: accountant.personId,
      budgetedCents: 10000,
    });
    expect(added.statusCode).toBe(400);
    expect(added.json().error.fields).toEqual({ personId: 'NOT_PARTNER' });
  });

  it('offer convert: a seller made an accountant falls back to the converting partner', async () => {
    const client = await testDb().client.create({ data: { name: 'Client A' } });
    const created = await call(s, 'POST', '/api/offers', {
      clientId: client.id,
      eventName: 'Event 1',
      eventDate: '2099-11-14',
      venue: 'Venue X',
      sellerId: s.world.b.id,
    });
    expect(created.statusCode).toBe(201);
    const offerId = created.json().id;
    expect((await call(s, 'PATCH', `/api/offers/${offerId}`, { disposition: 'WON' })).statusCode).toBe(200);
    await putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'ACCOUNTANT' });

    const draft = await call(s, 'GET', `/api/offers/${offerId}/event-draft`);
    expect(draft.json()).toMatchObject({ sellerId: s.world.a.id, producerId: s.world.a.id });
    const res = await call(s, 'POST', `/api/offers/${offerId}/convert`);
    expect(res.statusCode).toBe(201);
    expect(res.json().event).toMatchObject({ sellerId: s.world.a.id, producerId: s.world.a.id });
  });

  it('hours totals: accountants are not rows, except a former partner with hours that year', async () => {
    const rows = async () =>
      (await call(s, 'GET', '/api/hours/totals?year=2026')).json<{ partners: { partnerId: string; total: number }[]; grandTotal: number }>();
    expect((await rows()).partners.map((p) => p.partnerId)).toEqual([s.world.a.id, s.world.b.id, s.world.c.id]);

    await testDb().hourEntry.create({ data: { partnerId: s.world.b.id, date: new Date('2026-03-02'), comment: 'Work', hours: 2 } });
    await putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'ACCOUNTANT' });
    await putPartner(s.world.c.personId, { email: 'partner.c@example.com', role: 'ACCOUNTANT' });
    const after = await rows();
    expect(after.partners.map((p) => [p.partnerId, p.total])).toEqual([
      [s.world.a.id, 0],
      [s.world.b.id, 2],
    ]);
    expect(after.grandTotal).toBe(2);
    // The year page uses the same totals.
    const year = (await call(s, 'GET', '/api/years/2026')).json<{ hours: { partners: { partnerId: string }[] } }>();
    expect(year.hours.partners.map((p) => p.partnerId)).toEqual([s.world.a.id, s.world.b.id]);
  });

  it('yearSummary.producerCounts: accountants are not rows, except a former partner who produced a counted event', async () => {
    type Counts = { partners: { partnerId: string }[]; grandTotal: number };
    const counts = async () =>
      (await call(s, 'GET', '/api/events?year=2026')).json<{ yearSummary: { producerCounts: Counts } }>().yearSummary.producerCounts;
    expect((await counts()).partners.map((p) => p.partnerId)).toEqual([s.world.a.id, s.world.b.id, s.world.c.id]);

    await createEvent(s, { producerId: s.world.c.id }); // 2026-05-01, SOLD → Q2
    await putPartner(s.world.b.personId, { email: 'partner.b@example.com', role: 'ACCOUNTANT' });
    await putPartner(s.world.c.personId, { email: 'partner.c@example.com', role: 'ACCOUNTANT' });
    const after = await counts();
    expect(after.partners).toEqual([
      { partnerId: s.world.a.id, quarters: [0, 0, 0, 0], total: 0 },
      { partnerId: s.world.c.id, quarters: [0, 1, 0, 0], total: 1 },
    ]);
    expect(after.grandTotal).toBe(1);
    const year = (await call(s, 'GET', '/api/years/2026')).json();
    expect(year.events.producerCounts).toEqual(after);
  });

  it('freelancer link: an accountant is not a partner, so its person has a link (no PERSON_IS_PARTNER)', async () => {
    const res = await call(s, 'GET', `/api/people/${accountant.personId}/freelancer-link`);
    expect(res.statusCode).toBe(200);
    const token = res.json<{ sharePath: string }>().sharePath.slice(3);
    expect((await s.app.inject({ method: 'GET', url: `/api/public/freelancers/${token}` })).statusCode).toBe(200);
    // An active partner still has none.
    expect((await call(s, 'GET', `/api/people/${s.world.b.personId}/freelancer-link`)).statusCode).toBe(409);
  });
});

// ======================================================================== seed / import
describe('seed: optional partner role', () => {
  const exampleSeedPath = path.resolve(import.meta.dirname, '../seed/seed.example.json');
  type Doc = { partners: Record<string, unknown>[]; events: Json[]; offers: Json[]; tasks: Json[]; hours: Json[] };
  const example = () => structuredClone(readSeedFile(exampleSeedPath)) as Doc;
  const roles = async () =>
    (await testDb().partner.findMany({ select: { email: true, role: true }, orderBy: { email: 'asc' } })).map((p) => [p.email, p.role]);

  it('the example seed has one synthetic accountant; default PARTNER; insert-only (an existing partner keeps its role)', async () => {
    await resetDb();
    const doc = example();
    await loadSeed(testDb(), doc);
    expect(await roles()).toEqual([
      [ACCOUNTANT_EMAIL, 'ACCOUNTANT'],
      ['partner.a@example.com', 'PARTNER'],
      ['partner.b@example.com', 'PARTNER'],
      ['partner.c@example.com', 'PARTNER'],
      ['partner.d@example.com', 'PARTNER'],
      ['partner.e@example.com', 'PARTNER'],
    ]);

    for (const p of doc.partners) p.role = p.role === 'ACCOUNTANT' ? 'PARTNER' : 'ACCOUNTANT';
    doc.partners.find((p) => p.email === ACCOUNTANT_EMAIL)!.role = undefined;
    for (const list of [doc.events, doc.offers, doc.tasks, doc.hours]) list.length = 0; // keep it valid
    await loadSeed(testDb(), doc);
    expect((await roles()).filter(([, role]) => role === 'ACCOUNTANT')).toEqual([[ACCOUNTANT_EMAIL, 'ACCOUNTANT']]);
  });

  it('rejects an unknown role and an accountant as seller, producer, offer seller, task owner or hours partner', () => {
    const errorsOf = (input: unknown): string[] => {
      const result = validateSeed(input);
      return result.ok ? [] : result.errors;
    };
    expect(errorsOf(example())).toEqual([]);

    const badRole = example();
    badRole.partners[0]!.role = 'ADMIN';
    expect(errorsOf(badRole).some((e) => e.startsWith('partners.0.role'))).toBe(true);

    const doc = example();
    doc.events[0].seller = ACCOUNTANT_EMAIL;
    doc.events[0].producer = ACCOUNTANT_EMAIL;
    doc.offers[0].seller = ACCOUNTANT_EMAIL;
    doc.tasks[0].owner = ACCOUNTANT_EMAIL;
    doc.hours[0].partner = ACCOUNTANT_EMAIL;
    expect(errorsOf(doc)).toEqual([
      `events.0.seller: ${ACCOUNTANT_EMAIL} is an accountant, not a partner`,
      `events.0.producer: ${ACCOUNTANT_EMAIL} is an accountant, not a partner`,
      `offers.0.seller: ${ACCOUNTANT_EMAIL} is an accountant, not a partner`,
      `tasks.0.owner: ${ACCOUNTANT_EMAIL} is an accountant, not a partner`,
      `hours.0.partner: ${ACCOUNTANT_EMAIL} is an accountant, not a partner`,
    ]);
  });
});
