/**
 * yearSummary.producerCounts (docs/api-contract.md "Producer counts per quarter"; TASK-062).
 * Synthetic data only (BR-090); money is 1000 or multiples of 10000 cents.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dateFromIso } from '../src/domain/dates.js';
import { businessQuarter, producerCounts } from '../src/domain/producerCounts.js';
import { closeTestDb, createPartner, resetDb, testDb } from './helpers.js';
import { call, createEvent, startSession, type Json, type Session } from './eventFixtures.js';

describe('businessQuarter (Europe/Helsinki)', () => {
  it.each([
    ['2026-01-01', 0],
    ['2026-03-31', 0],
    ['2026-04-01', 1],
    ['2026-06-30', 1],
    ['2026-07-01', 2],
    ['2026-09-30', 2],
    ['2026-10-01', 3],
    ['2026-12-31', 3],
  ])('a start date of %s (DB date, UTC midnight) is quarter index %i', (iso, quarter) => {
    expect(businessQuarter(dateFromIso(iso))).toEqual({ year: 2026, quarter });
  });

  it('uses the Helsinki date of an instant, not the UTC date', () => {
    // 1 Apr 00:30 in Helsinki (EEST, UTC+3) is still 31 Mar in UTC
    expect(businessQuarter(new Date('2026-03-31T21:30:00.000Z'))).toEqual({ year: 2026, quarter: 1 });
    // 1 Jan 00:30 in Helsinki (EET, UTC+2) is still 31 Dec in UTC
    expect(businessQuarter(new Date('2025-12-31T22:30:00.000Z'))).toEqual({ year: 2026, quarter: 0 });
    // 31 Mar 23:30 in Helsinki stays Q1
    expect(businessQuarter(new Date('2026-03-31T20:30:00.000Z'))).toEqual({ year: 2026, quarter: 0 });
  });
});

describe('producerCounts', () => {
  const A = { id: 'a', active: true };
  const B = { id: 'b', active: true };
  const X = { id: 'x', active: false };
  const Y = { id: 'y', active: false };
  const ev = (producerId: string, iso: string, extra: { status?: string; deletedAt?: Date | null } = {}) => ({
    producerId,
    startDate: dateFromIso(iso),
    status: extra.status ?? 'SOLD',
    deletedAt: extra.deletedAt ?? null,
  });

  it('counts non-deleted SOLD events per producer per quarter, with row, column and grand totals', () => {
    const result = producerCounts(
      2026,
      [
        ev('a', '2026-01-01'),
        ev('a', '2026-03-31'),
        ev('a', '2026-04-01'),
        ev('b', '2026-12-31'),
        ev('b', '2026-07-01'),
        ev('b', '2026-05-01', { status: 'CANCELLED' }),
        ev('b', '2026-05-01', { deletedAt: new Date() }),
        ev('a', '2027-01-01'), // another year
      ],
      [A, B],
    );
    expect(result).toEqual({
      partners: [
        { partnerId: 'a', quarters: [2, 1, 0, 0], total: 3 },
        { partnerId: 'b', quarters: [0, 0, 1, 1], total: 2 },
      ],
      quarterTotals: [2, 1, 1, 1],
      grandTotal: 5,
    });
  });

  it('keeps active partners with zeros, inactive ones only with counted events, in the given order', () => {
    const result = producerCounts(
      2026,
      [ev('x', '2026-02-01'), ev('y', '2026-02-01', { status: 'CANCELLED' })],
      [X, A, Y, B],
    );
    expect(result.partners.map((p) => p.partnerId)).toEqual(['x', 'a', 'b']);
    expect(result.partners[0]).toEqual({ partnerId: 'x', quarters: [1, 0, 0, 0], total: 1 });
    expect(result.grandTotal).toBe(1);
  });

  it('is empty for no partners and no events', () => {
    expect(producerCounts(2026, [], [])).toEqual({ partners: [], quarterTotals: [0, 0, 0, 0], grandTotal: 0 });
  });
});

describe('GET /api/events and GET /api/years/{year}: producerCounts', () => {
  let s: Session;

  beforeEach(async () => {
    await resetDb();
    s = await startSession();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T09:00:00.000Z'));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await s.app.close();
  });
  afterAll(closeTestDb);

  async function get(url: string): Promise<Json> {
    const res = await call(s, 'GET', url);
    if (res.statusCode !== 200) throw new Error(`GET ${url} failed: ${res.statusCode} ${res.body}`);
    return res.json();
  }

  const deactivate = (partnerId: string) => testDb().partner.update({ where: { id: partnerId }, data: { active: false } });

  it('counts quarters from the start date; cancelled, deleted and other-year events are left out', async () => {
    const { a, b, c } = s.world;
    for (const startDate of ['2026-01-01', '2026-03-31']) await createEvent(s, { startDate, producerId: a.id });
    for (const startDate of ['2026-04-01', '2026-06-30']) await createEvent(s, { startDate, producerId: b.id });
    for (const startDate of ['2026-07-01', '2026-09-30', '2026-10-01', '2026-12-31']) await createEvent(s, { startDate, producerId: c.id });
    const cancelled = await createEvent(s, { startDate: '2026-02-01', producerId: a.id });
    await call(s, 'POST', `/api/events/${cancelled.id}/cancel`, { reason: 'Reason 1' });
    const deleted = await createEvent(s, { startDate: '2026-02-01', producerId: a.id });
    await call(s, 'POST', `/api/events/${deleted.id}/delete`, { reason: 'Reason 1' });
    await createEvent(s, { startDate: '2025-12-31', producerId: a.id });
    await createEvent(s, { startDate: '2027-01-01', producerId: a.id });

    const { yearSummary } = await get('/api/events?year=2026');
    expect(yearSummary.producerCounts).toEqual({
      partners: [
        { partnerId: a.id, quarters: [2, 0, 0, 0], total: 2 },
        { partnerId: b.id, quarters: [0, 2, 0, 0], total: 2 },
        { partnerId: c.id, quarters: [0, 0, 2, 2], total: 4 },
      ],
      quarterTotals: [2, 2, 2, 2],
      grandTotal: 8,
    });
    expect(yearSummary.producerCounts.grandTotal).toBe(yearSummary.eventCount);
    expect(yearSummary.cancelledCount).toBe(1);

    expect((await get('/api/years/2026')).events).toEqual(yearSummary);
    expect((await get('/api/events?year=2027')).yearSummary.producerCounts.partners[0]).toEqual({
      partnerId: a.id,
      quarters: [1, 0, 0, 0],
      total: 1,
    });
  });

  it('ignores every list filter except year', async () => {
    const { a, b, c } = s.world;
    await createEvent(s, { startDate: '2026-02-01', producerId: a.id, sellerId: a.id, venue: 'Venue A' });
    await createEvent(s, { startDate: '2026-08-01', producerId: b.id, sellerId: b.id, venue: 'Venue B' });
    const cancelled = await createEvent(s, { startDate: '2026-09-01', producerId: c.id });
    await call(s, 'POST', `/api/events/${cancelled.id}/cancel`, { reason: 'Reason 1' });
    const deleted = await createEvent(s, { startDate: '2026-10-01', producerId: c.id });
    await call(s, 'POST', `/api/events/${deleted.id}/delete`, { reason: 'Reason 1' });

    const expected = (await get('/api/events?year=2026')).yearSummary.producerCounts;
    expect(expected.quarterTotals).toEqual([1, 0, 1, 0]);
    for (const query of [
      'status=CANCELLED',
      'status=ALL',
      'when=past',
      'when=upcoming',
      `sellerId=${b.id}`,
      `producerId=${c.id}`,
      'q=nothing-matches',
      'deleted=true',
      'notFullyStaffed=true',
    ]) {
      expect((await get(`/api/events?year=2026&${query}`)).yearSummary.producerCounts, query).toEqual(expected);
    }
  });

  it('lists active partners with zeros and inactive partners only when they produced a counted event; name order', async () => {
    const { a, b, c } = s.world;
    // Created last but sorts first by name
    const first = await createPartner('Partner 0', 'partner.zero@example.com');
    await createEvent(s, { startDate: '2026-05-01', producerId: b.id });
    await createEvent(s, { startDate: '2026-11-01', producerId: first.id });
    // Partner C: inactive, only a cancelled event → no row
    const cancelled = await createEvent(s, { startDate: '2026-05-01', producerId: c.id });
    await call(s, 'POST', `/api/events/${cancelled.id}/cancel`, { reason: 'Reason 1' });
    await deactivate(c.id);
    // Partner 0: inactive with a counted event → row
    await deactivate(first.id);

    const { producerCounts: counts } = (await get('/api/events?year=2026')).yearSummary;
    expect(counts).toEqual({
      partners: [
        { partnerId: first.id, quarters: [0, 0, 0, 1], total: 1 },
        { partnerId: a.id, quarters: [0, 0, 0, 0], total: 0 },
        { partnerId: b.id, quarters: [0, 1, 0, 0], total: 1 },
      ],
      quarterTotals: [0, 1, 0, 1],
      grandTotal: 2,
    });
    // Other year: the inactive partners have nothing there
    const ids = (rows: { partnerId: string }[]) => rows.map((p) => p.partnerId);
    expect(ids((await get('/api/years/2025')).events.producerCounts.partners)).toEqual([a.id, b.id]);
    // Same order as GET /api/reference
    const ref: { partners: { id: string }[] } = await get('/api/reference');
    const refOrder = ref.partners.map((p) => p.id).filter((id) => [first.id, a.id, b.id].includes(id));
    expect(ids(counts.partners)).toEqual(refOrder);
  });
});
