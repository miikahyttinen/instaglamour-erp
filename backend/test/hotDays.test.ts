/**
 * Hot days (docs/api-contract.md "Hot days (owner request 2026-12-08)"; TASK-069).
 * Synthetic data only (BR-090).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db.js';
import type { OfferDisposition } from '../src/generated/prisma/client.js';
import { findHotDays, HOT_DAY_MIN_OFFERS } from '../src/offers/hotDays.js';
import { newShareToken } from '../src/offers/shareToken.js';
import { call, createEvent, startSession, type Session } from './eventFixtures.js';
import { closeTestDb, login, resetDb, testApp, testDb } from './helpers.js';

let s: Session;
let clientId: string;
let n = 0;

beforeEach(async () => {
  await resetDb();
  s = await startSession();
  clientId = (await testDb().client.create({ data: { name: 'Client A Oy' } })).id;
});
afterEach(async () => {
  await s.app.close();
});
afterAll(closeTestDb);

async function offer(eventDate: string, opts: { disposition?: OfferDisposition; deleted?: boolean } = {}) {
  n++;
  const token = newShareToken();
  return testDb().offer.create({
    data: {
      clientId,
      sellerId: s.world.a.id,
      eventName: `Event ${n}`,
      venue: 'Venue X',
      eventDate: new Date(`${eventDate}T00:00:00.000Z`),
      disposition: opts.disposition ?? 'PENDING',
      deletedAt: opts.deleted ? new Date() : null,
      shareToken: token.token,
      shareTokenHash: token.hash,
    },
  });
}

async function offers(eventDate: string, count: number) {
  for (let i = 0; i < count; i++) await offer(eventDate);
}

const hotDays = (query: string, session: Session = s) => call(session, 'GET', `/api/hot-days${query}`);

describe('GET /api/hot-days', () => {
  it('threshold is 3', () => {
    expect(HOT_DAY_MIN_OFFERS).toBe(3);
  });

  it('empty range → 200 []', async () => {
    const res = await hotDays('?from=2027-01-01&to=2027-12-31');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('2 offers on a date is not hot; 3 is; more are counted; ascending', async () => {
    await offers('2027-06-12', 2);
    await offers('2027-08-07', 3);
    await offers('2027-05-01', 4);
    const res = await hotDays('?from=2027-01-01&to=2027-12-31');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      { date: '2027-05-01', offerCount: 4 },
      { date: '2027-08-07', offerCount: 3 },
    ]);
  });

  it('a deleted offer is not counted', async () => {
    await offers('2027-06-12', 2);
    await offer('2027-06-12', { deleted: true });
    expect((await hotDays('?from=2027-06-12&to=2027-06-12')).json()).toEqual([]);
    await offer('2027-06-12');
    expect((await hotDays('?from=2027-06-12&to=2027-06-12')).json()).toEqual([{ date: '2027-06-12', offerCount: 3 }]);
  });

  it('counts offers of any status: lost, won, cancelled, no response', async () => {
    await offer('2027-03-20', { disposition: 'LOST_PRICE' });
    await offer('2027-03-20', { disposition: 'WON' });
    await offer('2027-03-20', { disposition: 'CANCELLED' });
    await offer('2027-03-20', { disposition: 'NO_RESPONSE' });
    await offer('2027-03-20', { disposition: 'LOST_COMPETITOR' });
    expect((await hotDays('?from=2027-03-20&to=2027-03-20')).json()).toEqual([{ date: '2027-03-20', offerCount: 5 }]);
  });

  it('counts expired offers (open, event date in the past)', async () => {
    await offers('2020-02-14', 3);
    expect((await hotDays('?from=2020-02-14&to=2020-02-14')).json()).toEqual([{ date: '2020-02-14', offerCount: 3 }]);
  });

  it('gigs (events) do not count', async () => {
    await offers('2027-09-04', 2);
    await createEvent(s, { startDate: '2027-09-04' });
    await createEvent(s, { startDate: '2027-09-04' });
    expect((await hotDays('?from=2027-09-04&to=2027-09-04')).json()).toEqual([]);
  });

  it('range is inclusive at both ends; dates just outside are excluded', async () => {
    await offers('2027-03-31', 3);
    await offers('2027-04-01', 3);
    await offers('2027-04-30', 3);
    await offers('2027-05-01', 3);
    expect((await hotDays('?from=2027-04-01&to=2027-04-30')).json()).toEqual([
      { date: '2027-04-01', offerCount: 3 },
      { date: '2027-04-30', offerCount: 3 },
    ]);
    expect((await hotDays('?from=2027-04-01&to=2027-04-01')).json()).toEqual([{ date: '2027-04-01', offerCount: 3 }]);
  });

  it('a span of exactly 400 days is allowed', async () => {
    await offers('2028-02-05', 3); // 2027-01-01 + 400 days
    const res = await hotDays('?from=2027-01-01&to=2028-02-05');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([{ date: '2028-02-05', offerCount: 3 }]);
  });

  describe('validation (400 VALIDATION_ERROR)', () => {
    const cases: [string, string, Record<string, string>][] = [
      ['both missing', '', { from: 'REQUIRED', to: 'REQUIRED' }],
      ['from missing', '?to=2027-01-01', { from: 'REQUIRED' }],
      ['to missing', '?from=2027-01-01', { to: 'REQUIRED' }],
      ['from empty', '?from=&to=2027-01-01', { from: 'REQUIRED' }],
      ['from not a date', '?from=tomorrow&to=2027-01-01', { from: 'INVALID_VALUE' }],
      ['to impossible date', '?from=2027-01-01&to=2027-02-30', { to: 'INVALID_VALUE' }],
      ['to wrong format', '?from=2027-01-01&to=2027-1-5', { to: 'INVALID_VALUE' }],
      ['from repeated', '?from=2027-01-01&from=2027-01-02&to=2027-01-05', { from: 'INVALID_VALUE' }],
      ['from after to', '?from=2027-01-02&to=2027-01-01', { to: 'INVALID_VALUE' }],
      ['span over 400 days', '?from=2027-01-01&to=2028-02-06', { to: 'INVALID_VALUE' }],
    ];
    it.each(cases)('%s', async (_name, query, fields) => {
      const res = await hotDays(query);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatchObject({ code: 'VALIDATION_ERROR', fields });
      expect(Object.keys(res.json().error.fields).sort()).toEqual(Object.keys(fields).sort());
    });
  });

  it('needs a session (401)', async () => {
    const app = await testApp();
    try {
      const res = await app.inject({ method: 'GET', url: '/api/hot-days?from=2027-01-01&to=2027-12-31' });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHENTICATED');
    } finally {
      await app.close();
    }
  });

  it('accountant → 403 FORBIDDEN (not on the allowlist), even with invalid params', async () => {
    await testDb().partner.create({
      data: { email: 'accountant@example.com', role: 'ACCOUNTANT', person: { create: { name: 'Accountant A' } } },
    });
    const acc = { ...s, cookie: await login(s.app, 'accountant@example.com') };
    for (const query of ['?from=2027-01-01&to=2027-12-31', '']) {
      const res = await hotDays(query, acc);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
  });
});

describe('findHotDays', () => {
  it('runs one grouped query (non-deleted, inclusive range, having count ≥ 3, ascending)', async () => {
    const groupBy = vi.fn().mockResolvedValue([{ eventDate: new Date('2027-05-01T00:00:00.000Z'), _count: { _all: 3 } }]);
    const db = { offer: { groupBy } } as unknown as Db;
    expect(await findHotDays(db, '2027-01-01', '2027-12-31')).toEqual([{ date: '2027-05-01', offerCount: 3 }]);
    expect(groupBy).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledWith({
      by: ['eventDate'],
      where: {
        deletedAt: null,
        eventDate: { gte: new Date('2027-01-01T00:00:00.000Z'), lte: new Date('2027-12-31T00:00:00.000Z') },
      },
      _count: { _all: true },
      having: { eventDate: { _count: { gte: HOT_DAY_MIN_OFFERS } } },
      orderBy: { eventDate: 'asc' },
    });
  });
});
