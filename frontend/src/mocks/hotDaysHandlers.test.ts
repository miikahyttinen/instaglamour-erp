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
    const expected = [{ date: day('03-03'), eventCount: 3 }];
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
      { date: day('04-07'), eventCount: 3 },
    ]);
    expect(await hotDaysApi.events({ from: '2020-04-04', to: '2020-04-04' })).toEqual([
      { date: '2020-04-04', eventCount: 3 },
    ]);
  });

  it('kind=events: range is inclusive and the result ascending', async () => {
    gigs(day('05-31'), 4);
    gigs(day('05-01'), 3);
    gigs(day('06-01'), 3);
    expect(await hotDaysApi.events({ from: day('05-01'), to: day('05-31') })).toEqual([
      { date: day('05-01'), eventCount: 3 },
      { date: day('05-31'), eventCount: 4 },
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
      { date: day('04-04'), offerCount: 3 },
      { date: day('04-30'), offerCount: 4 },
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
});
