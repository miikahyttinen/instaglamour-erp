/**
 * Hot days (docs/api-contract.md "Hot days count gigs, not offers (owner request 2026-12-09)"; TASK-070,
 * offer rule from TASK-069). Synthetic data only (BR-090).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db.js';
import type { OfferDisposition } from '../src/generated/prisma/client.js';
import {
  effectiveHotDays,
  findEventHotDays,
  findOfferHotDays,
  HOT_DAY_MIN_EVENTS,
  HOT_DAY_MIN_OFFERS,
} from '../src/hotDays/hotDays.js';
import { newShareToken } from '../src/offers/shareToken.js';
import { call, createEvent, startSession, type Json, type Session } from './eventFixtures.js';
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

/** A sold gig created through the API. */
const gig = (startDate: string, endDate: string | null = null) => createEvent(s, { startDate, endDate });

async function gigs(startDate: string, count: number) {
  for (let i = 0; i < count; i++) await gig(startDate);
}

const hotDays = (query: string, session: Session = s) => call(session, 'GET', `/api/hot-days${query}`);
const json = async (query: string): Promise<Json> => (await hotDays(query)).json();

describe('GET /api/hot-days', () => {
  it('thresholds are 3', () => {
    expect(HOT_DAY_MIN_EVENTS).toBe(3);
    expect(HOT_DAY_MIN_OFFERS).toBe(3);
  });

  describe('kind=events (default)', () => {
    it('empty range → 200 []', async () => {
      const res = await hotDays('?from=2027-01-01&to=2027-12-31');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([]);
    });

    it('2 sold gigs on a date is not hot; 3 is; more are counted; ascending; kind defaults to events', async () => {
      await gigs('2027-06-12', 2);
      await gigs('2027-08-07', 3);
      await gigs('2027-05-01', 4);
      const expected = [
        { date: '2027-05-01', eventCount: 4, source: 'AUTO' },
        { date: '2027-08-07', eventCount: 3, source: 'AUTO' },
      ];
      const res = await hotDays('?from=2027-01-01&to=2027-12-31');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual(expected);
      expect(await json('?from=2027-01-01&to=2027-12-31&kind=events')).toEqual(expected);
    });

    it('a cancelled gig is not counted (uncancel counts it again)', async () => {
      await gigs('2027-06-12', 2);
      const third = await gig('2027-06-12');
      expect(await json('?from=2027-06-12&to=2027-06-12')).toEqual([{ date: '2027-06-12', eventCount: 3, source: 'AUTO' }]);
      expect(
        (
          await call(s, 'POST', `/api/events/${third.id}/cancel`, {
            reason: 'Reason 1',
          })
        ).statusCode,
      ).toBe(200);
      expect(await json('?from=2027-06-12&to=2027-06-12')).toEqual([]);
      expect(
        (
          await call(s, 'POST', `/api/events/${third.id}/uncancel`, {
            reason: 'Reason 2',
          })
        ).statusCode,
      ).toBe(200);
      expect(await json('?from=2027-06-12&to=2027-06-12')).toEqual([{ date: '2027-06-12', eventCount: 3, source: 'AUTO' }]);
    });

    it('a deleted gig is not counted (restore counts it again)', async () => {
      await gigs('2027-06-12', 2);
      const third = await gig('2027-06-12');
      expect(
        (
          await call(s, 'POST', `/api/events/${third.id}/delete`, {
            reason: 'Duplicate',
          })
        ).statusCode,
      ).toBe(204);
      expect(await json('?from=2027-06-12&to=2027-06-12')).toEqual([]);
      expect((await call(s, 'POST', `/api/events/${third.id}/restore`)).statusCode).toBe(200);
      expect(await json('?from=2027-06-12&to=2027-06-12')).toEqual([{ date: '2027-06-12', eventCount: 3, source: 'AUTO' }]);
    });

    it('offers on the date do not count', async () => {
      await gigs('2027-09-04', 2);
      await offers('2027-09-04', 3);
      expect(await json('?from=2027-09-04&to=2027-09-04')).toEqual([]);
    });

    it('a multi-day gig counts on its start date only', async () => {
      await gigs('2027-07-02', 2);
      await gig('2027-07-01', '2027-07-03');
      await gigs('2027-07-01', 2);
      expect(await json('?from=2027-06-01&to=2027-07-31')).toEqual([{ date: '2027-07-01', eventCount: 3, source: 'AUTO' }]);
    });

    it('range is inclusive at both ends; dates just outside are excluded', async () => {
      await gigs('2027-03-31', 3);
      await gigs('2027-04-01', 3);
      await gigs('2027-04-30', 3);
      await gigs('2027-05-01', 3);
      expect(await json('?from=2027-04-01&to=2027-04-30')).toEqual([
        { date: '2027-04-01', eventCount: 3, source: 'AUTO' },
        { date: '2027-04-30', eventCount: 3, source: 'AUTO' },
      ]);
      expect(await json('?from=2027-04-01&to=2027-04-01')).toEqual([{ date: '2027-04-01', eventCount: 3, source: 'AUTO' }]);
    });

    it('a span of exactly 400 days is allowed', async () => {
      await gigs('2028-02-05', 3); // 2027-01-01 + 400 days
      const res = await hotDays('?from=2027-01-01&to=2028-02-05');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([{ date: '2028-02-05', eventCount: 3, source: 'AUTO' }]);
    });
  });

  describe('kind=offers', () => {
    it('empty range → 200 []', async () => {
      const res = await hotDays('?from=2027-01-01&to=2027-12-31&kind=offers');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([]);
    });

    it('2 offers on a date is not hot; 3 is; more are counted; ascending', async () => {
      await offers('2027-06-12', 2);
      await offers('2027-08-07', 3);
      await offers('2027-05-01', 4);
      expect(await json('?from=2027-01-01&to=2027-12-31&kind=offers')).toEqual([
        { date: '2027-05-01', offerCount: 4, source: 'AUTO' },
        { date: '2027-08-07', offerCount: 3, source: 'AUTO' },
      ]);
    });

    it('a deleted offer is not counted', async () => {
      await offers('2027-06-12', 2);
      await offer('2027-06-12', { deleted: true });
      expect(await json('?from=2027-06-12&to=2027-06-12&kind=offers')).toEqual([]);
      await offer('2027-06-12');
      expect(await json('?from=2027-06-12&to=2027-06-12&kind=offers')).toEqual([{ date: '2027-06-12', offerCount: 3, source: 'AUTO' }]);
    });

    it('counts offers of any status: lost, won, cancelled, no response', async () => {
      await offer('2027-03-20', { disposition: 'LOST_PRICE' });
      await offer('2027-03-20', { disposition: 'WON' });
      await offer('2027-03-20', { disposition: 'CANCELLED' });
      await offer('2027-03-20', { disposition: 'NO_RESPONSE' });
      await offer('2027-03-20', { disposition: 'LOST_COMPETITOR' });
      expect(await json('?from=2027-03-20&to=2027-03-20&kind=offers')).toEqual([{ date: '2027-03-20', offerCount: 5, source: 'AUTO' }]);
    });

    it('counts expired offers (open, event date in the past)', async () => {
      await offers('2020-02-14', 3);
      expect(await json('?from=2020-02-14&to=2020-02-14&kind=offers')).toEqual([{ date: '2020-02-14', offerCount: 3, source: 'AUTO' }]);
    });

    it('gigs do not count', async () => {
      await offers('2027-09-04', 2);
      await gigs('2027-09-04', 3);
      expect(await json('?from=2027-09-04&to=2027-09-04&kind=offers')).toEqual([]);
    });

    it('range is inclusive at both ends; a span of exactly 400 days is allowed', async () => {
      await offers('2027-03-31', 3);
      await offers('2027-04-01', 3);
      await offers('2027-04-30', 3);
      await offers('2027-05-01', 3);
      expect(await json('?from=2027-04-01&to=2027-04-30&kind=offers')).toEqual([
        { date: '2027-04-01', offerCount: 3, source: 'AUTO' },
        { date: '2027-04-30', offerCount: 3, source: 'AUTO' },
      ]);
      await offers('2028-02-05', 3); // 2027-01-01 + 400 days
      const res = await hotDays('?from=2027-01-01&to=2028-02-05&kind=offers');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toContainEqual({ date: '2028-02-05', offerCount: 3, source: 'AUTO' });
    });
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
      ['from after to (offers)', '?from=2027-01-02&to=2027-01-01&kind=offers', { to: 'INVALID_VALUE' }],
      ['span over 400 days (offers)', '?from=2027-01-01&to=2028-02-06&kind=offers', { to: 'INVALID_VALUE' }],
      ['kind unknown', '?from=2027-01-01&to=2027-01-05&kind=gigs', { kind: 'INVALID_VALUE' }],
      ['kind wrong case', '?from=2027-01-01&to=2027-01-05&kind=EVENTS', { kind: 'INVALID_VALUE' }],
      ['kind empty', '?from=2027-01-01&to=2027-01-05&kind=', { kind: 'INVALID_VALUE' }],
      ['kind repeated', '?from=2027-01-01&to=2027-01-05&kind=events&kind=offers', { kind: 'INVALID_VALUE' }],
      ['kind unknown and from missing', '?to=2027-01-05&kind=x', { from: 'REQUIRED', kind: 'INVALID_VALUE' }],
    ];
    it.each(cases)('%s', async (_name, query, fields) => {
      const res = await hotDays(query);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatchObject({
        code: 'VALIDATION_ERROR',
        fields,
      });
      expect(Object.keys(res.json().error.fields).sort()).toEqual(Object.keys(fields).sort());
    });
  });

  it('needs a session (401)', async () => {
    const app = await testApp();
    try {
      for (const kind of ['', '&kind=offers']) {
        const res = await app.inject({
          method: 'GET',
          url: `/api/hot-days?from=2027-01-01&to=2027-12-31${kind}`,
        });
        expect(res.statusCode).toBe(401);
        expect(res.json().error.code).toBe('UNAUTHENTICATED');
      }
    } finally {
      await app.close();
    }
  });

  it('accountant → 403 FORBIDDEN (not on the allowlist), for both kinds, even with invalid params', async () => {
    await testDb().partner.create({
      data: {
        email: 'accountant@example.com',
        role: 'ACCOUNTANT',
        person: { create: { name: 'Accountant A' } },
      },
    });
    const acc = { ...s, cookie: await login(s.app, 'accountant@example.com') };
    for (const query of ['?from=2027-01-01&to=2027-12-31', '?from=2027-01-01&to=2027-12-31&kind=offers', '?kind=x']) {
      const res = await hotDays(query, acc);
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
  });
});

describe('findEventHotDays', () => {
  it('runs one grouped count (non-deleted SOLD, inclusive range, ascending, no HAVING) and one marks query', async () => {
    const groupBy = vi.fn().mockResolvedValue([
      { startDate: new Date('2027-05-01T00:00:00.000Z'), _count: { _all: 3 } },
      { startDate: new Date('2027-05-02T00:00:00.000Z'), _count: { _all: 2 } },
    ]);
    const findMany = vi.fn().mockResolvedValue([]);
    const db = { event: { groupBy }, hotDayMark: { findMany } } as unknown as Db;
    expect(await findEventHotDays(db, '2027-01-01', '2027-12-31')).toEqual([
      { date: '2027-05-01', eventCount: 3, source: 'AUTO' },
    ]);
    const range = { gte: new Date('2027-01-01T00:00:00.000Z'), lte: new Date('2027-12-31T00:00:00.000Z') };
    expect(groupBy).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledWith({
      by: ['startDate'],
      where: { deletedAt: null, status: 'SOLD', startDate: range },
      _count: { _all: true },
      orderBy: { startDate: 'asc' },
    });
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({ where: { date: range }, orderBy: { date: 'asc' } });
  });
});

describe('findOfferHotDays', () => {
  it('runs one grouped count (non-deleted, inclusive range, ascending, no HAVING) and one marks query', async () => {
    const groupBy = vi.fn().mockResolvedValue([
      { eventDate: new Date('2027-05-01T00:00:00.000Z'), _count: { _all: 3 } },
      { eventDate: new Date('2027-05-02T00:00:00.000Z'), _count: { _all: 1 } },
    ]);
    const findMany = vi.fn().mockResolvedValue([]);
    const db = { offer: { groupBy }, hotDayMark: { findMany } } as unknown as Db;
    expect(await findOfferHotDays(db, '2027-01-01', '2027-12-31')).toEqual([
      { date: '2027-05-01', offerCount: 3, source: 'AUTO' },
    ]);
    const range = { gte: new Date('2027-01-01T00:00:00.000Z'), lte: new Date('2027-12-31T00:00:00.000Z') };
    expect(groupBy).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledWith({
      by: ['eventDate'],
      where: { deletedAt: null, eventDate: range },
      _count: { _all: true },
      orderBy: { eventDate: 'asc' },
    });
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith({ where: { date: range }, orderBy: { date: 'asc' } });
  });
});

describe('effectiveHotDays', () => {
  const counts = new Map([
    ['2027-01-03', 5],
    ['2027-01-01', 3],
    ['2027-01-02', 2],
    ['2027-01-04', 4],
  ]);
  it('no marks: dates at or above the threshold, AUTO, ascending', () => {
    expect(effectiveHotDays(counts, [], 3)).toEqual([
      { date: '2027-01-01', count: 3, source: 'AUTO' },
      { date: '2027-01-03', count: 5, source: 'AUTO' },
      { date: '2027-01-04', count: 4, source: 'AUTO' },
    ]);
  });
  it('hot mark lists a date below the threshold or with no count (0); not-hot mark hides one above', () => {
    expect(
      effectiveHotDays(
        counts,
        [
          { date: '2027-01-02', hot: true },
          { date: '2027-01-03', hot: false },
          { date: '2027-01-09', hot: true },
          { date: '2027-01-04', hot: true },
          { date: '2027-01-10', hot: false },
        ],
        3,
      ),
    ).toEqual([
      { date: '2027-01-01', count: 3, source: 'AUTO' },
      { date: '2027-01-02', count: 2, source: 'MANUAL' },
      { date: '2027-01-04', count: 4, source: 'MANUAL' },
      { date: '2027-01-09', count: 0, source: 'MANUAL' },
    ]);
  });
});
