/**
 * Manual hot-day marks (docs/api-contract.md "Manual hot-day marks (owner request 2026-12-09)"; TASK-071).
 * Synthetic data only (BR-090).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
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

async function offers(eventDate: string, count: number) {
  for (let i = 0; i < count; i++) {
    n++;
    const token = newShareToken();
    await testDb().offer.create({
      data: {
        clientId,
        sellerId: s.world.a.id,
        eventName: `Event ${n}`,
        venue: 'Venue X',
        eventDate: new Date(`${eventDate}T00:00:00.000Z`),
        shareToken: token.token,
        shareTokenHash: token.hash,
      },
    });
  }
}

async function gigs(startDate: string, count: number) {
  for (let i = 0; i < count; i++) await createEvent(s, { startDate });
}

const put = (date: string, body: unknown, session: Session = s) => call(session, 'PUT', `/api/hot-days/${date}`, body);
const del = (date: string, session: Session = s) => call(session, 'DELETE', `/api/hot-days/${date}`);
const marks = (query: string, session: Session = s) => call(session, 'GET', `/api/hot-days/marks${query}`);
const hotDays = async (query: string): Promise<Json> => {
  const res = await call(s, 'GET', `/api/hot-days${query}`);
  expect(res.statusCode).toBe(200);
  return res.json();
};

async function mark(date: string, hot: boolean, session: Session = s): Promise<Json> {
  const res = await put(date, { hot }, session);
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('PUT /api/hot-days/{date}', () => {
  it('creates a mark → 200 HotDayMark with setBy = caller and setAt; stored', async () => {
    const before = Date.now();
    const res = await put('2027-06-12', { hot: true });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(['date', 'hot', 'setAt', 'setBy']);
    expect(body).toMatchObject({ date: '2027-06-12', hot: true, setBy: s.world.a.id });
    expect(new Date(body.setAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    const row = await testDb().hotDayMark.findUniqueOrThrow({ where: { date: new Date('2027-06-12T00:00:00.000Z') } });
    expect(row).toMatchObject({ hot: true, setById: s.world.a.id });
  });

  it('upserts: another partner flips the mark; setBy and setAt follow the last writer', async () => {
    const first = await mark('2027-06-12', true);
    const b = { ...s, cookie: await login(s.app, 'partner.b@example.com') };
    const second = await mark('2027-06-12', false, b);
    expect(second).toMatchObject({ date: '2027-06-12', hot: false, setBy: s.world.b.id });
    expect(new Date(second.setAt).getTime()).toBeGreaterThanOrEqual(new Date(first.setAt).getTime());
    expect(await testDb().hotDayMark.count()).toBe(1);
  });

  it('ignores unknown body keys', async () => {
    const res = await put('2027-06-12', { hot: false, date: '2027-01-01', setBy: s.world.b.id });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ date: '2027-06-12', hot: false, setBy: s.world.a.id });
  });

  describe('validation (400 VALIDATION_ERROR)', () => {
    const cases: [string, string, unknown, Record<string, string>][] = [
      ['hot missing', '2027-06-12', {}, { hot: 'REQUIRED' }],
      ['hot null', '2027-06-12', { hot: null }, { hot: 'REQUIRED' }],
      ['hot a string', '2027-06-12', { hot: 'true' }, { hot: 'INVALID_VALUE' }],
      ['hot a number', '2027-06-12', { hot: 1 }, { hot: 'INVALID_VALUE' }],
      ['date not a date', 'tomorrow', { hot: true }, { date: 'INVALID_VALUE' }],
      ['date impossible', '2027-02-30', { hot: true }, { date: 'INVALID_VALUE' }],
      ['date wrong format', '2027-6-12', { hot: true }, { date: 'INVALID_VALUE' }],
      ['date and hot both invalid', '2027-13-01', { hot: 'yes' }, { date: 'INVALID_VALUE', hot: 'INVALID_VALUE' }],
    ];
    it.each(cases)('%s', async (_name, date, body, fields) => {
      const res = await put(date, body);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatchObject({ code: 'VALIDATION_ERROR', fields });
      expect(Object.keys(res.json().error.fields).sort()).toEqual(Object.keys(fields).sort());
      expect(await testDb().hotDayMark.count()).toBe(0);
    });

    it('no body → hot REQUIRED', async () => {
      const res = await call(s, 'PUT', '/api/hot-days/2027-06-12');
      expect(res.statusCode).toBe(400);
      expect(res.json().error.fields).toEqual({ hot: 'REQUIRED' });
    });
  });
});

describe('DELETE /api/hot-days/{date}', () => {
  it('removes the mark → 204; idempotent (204 again with no mark)', async () => {
    await mark('2027-06-12', true);
    await mark('2027-06-13', false);
    const res = await del('2027-06-12');
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect((await testDb().hotDayMark.findMany()).map((m) => m.hot)).toEqual([false]);
    expect((await del('2027-06-12')).statusCode).toBe(204);
    expect((await del('2027-01-01')).statusCode).toBe(204);
    expect(await testDb().hotDayMark.count()).toBe(1);
  });

  it('invalid date → 400 date: INVALID_VALUE', async () => {
    for (const date of ['tomorrow', '2027-02-30', '2027-6-12']) {
      const res = await del(date);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatchObject({ code: 'VALIDATION_ERROR', fields: { date: 'INVALID_VALUE' } });
    }
  });
});

describe('GET /api/hot-days/marks', () => {
  it('lists marks in the inclusive range, ascending', async () => {
    await mark('2027-05-01', false);
    await mark('2027-04-30', true);
    await mark('2027-04-01', true);
    await mark('2027-03-31', true);
    const res = await marks('?from=2027-04-01&to=2027-04-30');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      { date: '2027-04-01', hot: true, setBy: s.world.a.id, setAt: expect.any(String) },
      { date: '2027-04-30', hot: true, setBy: s.world.a.id, setAt: expect.any(String) },
    ]);
    expect(await (await marks('?from=2027-01-01&to=2027-12-31')).json()).toHaveLength(4);
    expect(await (await marks('?from=2028-01-01&to=2028-12-31')).json()).toEqual([]);
  });

  const cases: [string, string, Record<string, string>][] = [
    ['both missing', '', { from: 'REQUIRED', to: 'REQUIRED' }],
    ['from empty', '?from=&to=2027-01-01', { from: 'REQUIRED' }],
    ['to impossible date', '?from=2027-01-01&to=2027-02-30', { to: 'INVALID_VALUE' }],
    ['from after to', '?from=2027-01-02&to=2027-01-01', { to: 'INVALID_VALUE' }],
    ['span over 400 days', '?from=2027-01-01&to=2028-02-06', { to: 'INVALID_VALUE' }],
  ];
  it.each(cases)('validation: %s → 400', async (_name, query, fields) => {
    const res = await marks(query);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: 'VALIDATION_ERROR', fields });
    expect(Object.keys(res.json().error.fields).sort()).toEqual(Object.keys(fields).sort());
  });

  it('a span of exactly 400 days is allowed', async () => {
    expect((await marks('?from=2027-01-01&to=2028-02-05')).statusCode).toBe(200);
  });
});

describe('GET /api/hot-days with marks', () => {
  it('kind=events: hot mark below the threshold → MANUAL with the real count (even 0)', async () => {
    await gigs('2027-06-12', 1);
    await mark('2027-06-12', true);
    await mark('2027-06-20', true);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30')).toEqual([
      { date: '2027-06-12', eventCount: 1, source: 'MANUAL' },
      { date: '2027-06-20', eventCount: 0, source: 'MANUAL' },
    ]);
  });

  it('kind=events: not-hot mark above the threshold → omitted; other dates stay AUTO', async () => {
    await gigs('2027-06-12', 3);
    await gigs('2027-06-13', 4);
    await mark('2027-06-12', false);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30')).toEqual([
      { date: '2027-06-13', eventCount: 4, source: 'AUTO' },
    ]);
  });

  it('kind=events: hot mark above the threshold → MANUAL', async () => {
    await gigs('2027-06-12', 3);
    await mark('2027-06-12', true);
    expect(await hotDays('?from=2027-06-12&to=2027-06-12')).toEqual([
      { date: '2027-06-12', eventCount: 3, source: 'MANUAL' },
    ]);
  });

  it('deleting the mark restores the automatic rule', async () => {
    await gigs('2027-06-12', 3);
    await gigs('2027-06-13', 1);
    await mark('2027-06-12', false);
    await mark('2027-06-13', true);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30')).toEqual([
      { date: '2027-06-13', eventCount: 1, source: 'MANUAL' },
    ]);
    expect((await del('2027-06-12')).statusCode).toBe(204);
    expect((await del('2027-06-13')).statusCode).toBe(204);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30')).toEqual([
      { date: '2027-06-12', eventCount: 3, source: 'AUTO' },
    ]);
  });

  it('kind=offers ignores marks: hot mark below the threshold and not-hot mark above have no effect; all AUTO', async () => {
    await offers('2027-06-12', 2);
    await offers('2027-06-13', 3);
    await offers('2027-06-14', 3);
    await mark('2027-06-12', true);
    await mark('2027-06-13', false);
    await mark('2027-06-20', true); // no offers at all
    const expected = [
      { date: '2027-06-13', offerCount: 3, source: 'AUTO' },
      { date: '2027-06-14', offerCount: 3, source: 'AUTO' },
    ];
    expect(await hotDays('?from=2027-06-01&to=2027-06-30&kind=offers')).toEqual(expected);
    // Same result after the marks are removed.
    for (const date of ['2027-06-12', '2027-06-13', '2027-06-20']) expect((await del(date)).statusCode).toBe(204);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30&kind=offers')).toEqual(expected);
  });

  it('the same marks apply to kind=events but not to kind=offers', async () => {
    await offers('2027-06-12', 3);
    await gigs('2027-06-12', 3);
    await gigs('2027-06-13', 1);
    await mark('2027-06-12', false);
    await mark('2027-06-13', true);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30')).toEqual([
      { date: '2027-06-13', eventCount: 1, source: 'MANUAL' },
    ]);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30&kind=offers')).toEqual([
      { date: '2027-06-12', offerCount: 3, source: 'AUTO' },
    ]);
  });

  it('marks outside the range are not listed', async () => {
    await mark('2027-05-31', true);
    await mark('2027-07-01', true);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30')).toEqual([]);
    expect(await hotDays('?from=2027-06-01&to=2027-06-30&kind=offers')).toEqual([]);
  });
});

describe('access', () => {
  it('needs a session (401)', async () => {
    const app = await testApp();
    try {
      for (const [method, url] of [
        ['PUT', '/api/hot-days/2027-06-12'],
        ['DELETE', '/api/hot-days/2027-06-12'],
        ['GET', '/api/hot-days/marks?from=2027-01-01&to=2027-12-31'],
      ] as const) {
        const res = await app.inject({ method, url, payload: method === 'PUT' ? { hot: true } : undefined });
        expect(res.statusCode).toBe(401);
        expect(res.json().error.code).toBe('UNAUTHENTICATED');
      }
    } finally {
      await app.close();
    }
  });

  it('accountant → 403 FORBIDDEN on PUT, DELETE and marks (nothing stored)', async () => {
    await testDb().partner.create({
      data: { email: 'accountant@example.com', role: 'ACCOUNTANT', person: { create: { name: 'Accountant A' } } },
    });
    await mark('2027-06-13', true);
    const acc = { ...s, cookie: await login(s.app, 'accountant@example.com') };
    for (const res of [
      await put('2027-06-12', { hot: true }, acc),
      await put('bad', {}, acc),
      await del('2027-06-13', acc),
      await marks('?from=2027-01-01&to=2027-12-31', acc),
    ]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('FORBIDDEN');
    }
    expect((await testDb().hotDayMark.findMany()).map((m) => m.setById)).toEqual([s.world.a.id]);
  });
});
