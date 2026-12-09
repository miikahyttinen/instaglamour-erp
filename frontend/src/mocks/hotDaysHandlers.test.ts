// Hot days mock (contract "Hot days count gigs, not offers", 2026-12-09). Synthetic data only.
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { hotDaysApi } from '../api/endpoints';
import { addMockClient, addMockEvent, TEST_YEAR } from '../test/eventFixtures';
import { addMockOffer } from '../test/offerFixtures';
import { ACCOUNTANT_EMAIL, signInMock } from '../test/renderApp';

const day = (md: string) => `${TEST_YEAR}-${md}`;

async function fieldsOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).status).toBe(400);
  expect((error as ApiError).code).toBe('VALIDATION_ERROR');
  return (error as ApiError).fields;
}

describe('hot days mock', () => {
  let clientId: string;
  beforeEach(() => {
    signInMock();
    clientId = addMockClient('Client X').id;
  });

  const offers = (date: string, n: number) =>
    Array.from({ length: n }, () => addMockOffer({ clientId, eventDate: date }));

  const gigs = (date: string, n: number) => Array.from({ length: n }, () => addMockEvent({ startDate: date }));

  it('kind=events (default): a date with 3 sold gigs is hot, 2 is not; offers do not count', async () => {
    gigs(day('03-03'), 3);
    gigs(day('03-04'), 2);
    offers(day('03-04'), 3);
    const expected = [{ date: day('03-03'), eventCount: 3, source: 'AUTO' }];
    expect(await hotDaysApi.events({ from: day('03-01'), to: day('03-31') })).toEqual(expected);
    // No kind = events.
    const res = await fetch(`/api/hot-days?from=${day('03-01')}&to=${day('03-31')}`);
    expect(await res.json()).toEqual(expected);
  });

  it('kind=events: cancelled and deleted gigs do not count; only the start date counts', async () => {
    const [, , cancelled] = gigs(day('04-04'), 3);
    cancelled!.status = 'CANCELLED';
    const [deleted] = gigs(day('04-05'), 3);
    deleted!.deletedAt = '2030-01-01T00:00:00Z';
    gigs(day('04-06'), 2);
    addMockEvent({ startDate: day('04-03'), endDate: day('04-06') });
    gigs(day('04-07'), 3);
    // Past sold gigs (played) count too.
    gigs('2020-04-04', 3);
    expect(await hotDaysApi.events({ from: day('04-01'), to: day('04-30') })).toEqual([
      { date: day('04-07'), eventCount: 3, source: 'AUTO' },
    ]);
    expect(await hotDaysApi.events({ from: '2020-04-04', to: '2020-04-04' })).toEqual([
      { date: '2020-04-04', eventCount: 3, source: 'AUTO' },
    ]);
  });

  it('kind=events: range is inclusive and the result ascending', async () => {
    gigs(day('05-31'), 4);
    gigs(day('05-01'), 3);
    gigs(day('06-01'), 3);
    expect(await hotDaysApi.events({ from: day('05-01'), to: day('05-31') })).toEqual([
      { date: day('05-01'), eventCount: 3, source: 'AUTO' },
      { date: day('05-31'), eventCount: 4, source: 'AUTO' },
    ]);
  });

  it('kind=offers: 3 non-deleted offers of any status; gigs do not count', async () => {
    addMockOffer({ clientId, eventDate: day('04-04'), disposition: 'WON' });
    addMockOffer({ clientId, eventDate: day('04-04'), disposition: 'LOST_PRICE' });
    addMockOffer({ clientId, eventDate: day('04-04') });
    const deleted = offers(day('04-05'), 3);
    deleted[0]!.deletedAt = '2030-01-01T00:00:00Z';
    gigs(day('04-06'), 3);
    offers(day('04-30'), 4);
    expect(await hotDaysApi.offers({ from: day('04-01'), to: day('04-30') })).toEqual([
      { date: day('04-04'), offerCount: 3, source: 'AUTO' },
      { date: day('04-30'), offerCount: 4, source: 'AUTO' },
    ]);
  });

  it('an unknown kind is 400 kind: INVALID_VALUE', async () => {
    const res = await fetch(`/api/hot-days?from=${day('03-01')}&to=${day('03-31')}&kind=gigs`);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; fields: Record<string, string> } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields).toEqual({ kind: 'INVALID_VALUE' });
  });

  it('validates from / to', async () => {
    expect(await fieldsOf(hotDaysApi.events({ from: '', to: '' }))).toEqual({ from: 'REQUIRED', to: 'REQUIRED' });
    expect(await fieldsOf(hotDaysApi.events({ from: '2030-02-30', to: day('03-01') }))).toEqual({
      from: 'INVALID_VALUE',
    });
    expect(await fieldsOf(hotDaysApi.events({ from: day('03-02'), to: day('03-01') }))).toEqual({
      to: 'INVALID_VALUE',
    });
    expect(await fieldsOf(hotDaysApi.events({ from: '2030-01-01', to: '2031-02-06' }))).toEqual({
      to: 'INVALID_VALUE',
    });
    // A full leap year (Jan 1 – Dec 31) is fine.
    await expect(hotDaysApi.events({ from: '2032-01-01', to: '2032-12-31' })).resolves.toEqual([]);
  });

  it('accountants get 403', async () => {
    signInMock(ACCOUNTANT_EMAIL);
    const error = await hotDaysApi.events({ from: day('01-01'), to: day('12-31') }).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(403);
  });

  describe('manual marks (contract "Manual hot-day marks")', () => {
    const year = { from: day('01-01'), to: day('12-31') };

    it('hot=true lists a date below the threshold (MANUAL, real count) for gigs only; marks list it', async () => {
      gigs(day('07-01'), 1);
      const me = signInMock();
      const mark = await hotDaysApi.setMark(day('07-01'), true);
      expect(mark).toEqual({ date: day('07-01'), hot: true, setBy: me.id, setAt: expect.any(String) as string });
      expect(await hotDaysApi.events(year)).toEqual([{ date: day('07-01'), eventCount: 1, source: 'MANUAL' }]);
      // The offer rule ("hot offer date") ignores marks.
      expect(await hotDaysApi.offers(year)).toEqual([]);
      expect(await hotDaysApi.marks(year)).toEqual([mark]);
      // Outside the range: not listed.
      expect(await hotDaysApi.marks({ from: day('07-02'), to: day('07-31') })).toEqual([]);
    });

    it('a hot=true mark on an automatically hot date turns its source to MANUAL', async () => {
      gigs(day('07-03'), 3);
      await hotDaysApi.setMark(day('07-03'), true);
      expect(await hotDaysApi.events(year)).toEqual([{ date: day('07-03'), eventCount: 3, source: 'MANUAL' }]);
    });

    it('hot=false hides a gig date above the threshold (offers stay AUTO); upsert; DELETE → automatic again (idempotent)', async () => {
      gigs(day('08-08'), 4);
      offers(day('08-08'), 3);
      await hotDaysApi.setMark(day('08-08'), true);
      await hotDaysApi.setMark(day('08-08'), false);
      expect(await hotDaysApi.events(year)).toEqual([]);
      expect(await hotDaysApi.offers(year)).toEqual([{ date: day('08-08'), offerCount: 3, source: 'AUTO' }]);
      expect(await hotDaysApi.marks(year)).toEqual([expect.objectContaining({ date: day('08-08'), hot: false })]);

      await expect(hotDaysApi.clearMark(day('08-08'))).resolves.toBeUndefined();
      await expect(hotDaysApi.clearMark(day('08-08'))).resolves.toBeUndefined();
      expect(await hotDaysApi.events(year)).toEqual([{ date: day('08-08'), eventCount: 4, source: 'AUTO' }]);
      expect(await hotDaysApi.marks(year)).toEqual([]);
    });

    it('validates the date, hot and the marks range', async () => {
      expect(await fieldsOf(hotDaysApi.setMark('2030-02-30', true))).toEqual({ date: 'INVALID_VALUE' });
      const put = (body: unknown) =>
        fetch(`/api/hot-days/${day('03-03')}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      expect(((await (await put({})).json()) as { error: { fields: unknown } }).error.fields).toEqual({ hot: 'REQUIRED' });
      expect(((await (await put({ hot: 'yes' })).json()) as { error: { fields: unknown } }).error.fields).toEqual({
        hot: 'INVALID_VALUE',
      });
      expect(await fieldsOf(hotDaysApi.marks({ from: day('03-02'), to: day('03-01') }))).toEqual({ to: 'INVALID_VALUE' });
      expect(await fieldsOf(hotDaysApi.marks({ from: '', to: day('03-01') }))).toEqual({ from: 'REQUIRED' });
    });

    it('accountants get 403 on PUT, DELETE and marks', async () => {
      signInMock(ACCOUNTANT_EMAIL);
      for (const call of [
        hotDaysApi.setMark(day('03-03'), true),
        hotDaysApi.clearMark(day('03-03')),
        hotDaysApi.marks(year),
      ]) {
        const error = await call.catch((e: unknown) => e);
        expect((error as ApiError).status).toBe(403);
      }
    });
  });
});
