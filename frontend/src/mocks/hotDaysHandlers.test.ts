// Hot days mock (contract "Hot days", owner request 2026-12-08). Synthetic data only.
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

  it('a date with 3 offers is hot, 2 is not; gigs do not count', async () => {
    offers(day('03-03'), 3);
    offers(day('03-04'), 2);
    addMockEvent({ startDate: day('03-04') });
    expect(await hotDaysApi.list({ from: day('03-01'), to: day('03-31') })).toEqual([
      { date: day('03-03'), offerCount: 3 },
    ]);
  });

  it('counts every status but not deleted offers', async () => {
    addMockOffer({ clientId, eventDate: day('04-04'), disposition: 'WON' });
    addMockOffer({ clientId, eventDate: day('04-04'), disposition: 'LOST_PRICE' });
    addMockOffer({ clientId, eventDate: day('04-04') });
    const deleted = offers(day('04-05'), 3);
    deleted[0]!.deletedAt = '2030-01-01T00:00:00Z';
    // Expired (open, date passed) counts too.
    offers('2020-04-04', 3);
    expect(await hotDaysApi.list({ from: day('04-01'), to: day('04-30') })).toEqual([
      { date: day('04-04'), offerCount: 3 },
    ]);
    expect(await hotDaysApi.list({ from: '2020-04-04', to: '2020-04-04' })).toEqual([
      { date: '2020-04-04', offerCount: 3 },
    ]);
  });

  it('range is inclusive and the result ascending', async () => {
    offers(day('05-31'), 4);
    offers(day('05-01'), 3);
    offers(day('06-01'), 3);
    expect(await hotDaysApi.list({ from: day('05-01'), to: day('05-31') })).toEqual([
      { date: day('05-01'), offerCount: 3 },
      { date: day('05-31'), offerCount: 4 },
    ]);
  });

  it('validates from / to', async () => {
    expect(await fieldsOf(hotDaysApi.list({ from: '', to: '' }))).toEqual({ from: 'REQUIRED', to: 'REQUIRED' });
    expect(await fieldsOf(hotDaysApi.list({ from: '2030-02-30', to: day('03-01') }))).toEqual({
      from: 'INVALID_VALUE',
    });
    expect(await fieldsOf(hotDaysApi.list({ from: day('03-02'), to: day('03-01') }))).toEqual({
      to: 'INVALID_VALUE',
    });
    expect(await fieldsOf(hotDaysApi.list({ from: '2030-01-01', to: '2031-02-06' }))).toEqual({
      to: 'INVALID_VALUE',
    });
    // A full leap year (Jan 1 – Dec 31) is fine.
    await expect(hotDaysApi.list({ from: '2032-01-01', to: '2032-12-31' })).resolves.toEqual([]);
  });

  it('accountants get 403', async () => {
    signInMock(ACCOUNTANT_EMAIL);
    const error = await hotDaysApi.list({ from: day('01-01'), to: day('12-31') }).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(403);
  });
});
