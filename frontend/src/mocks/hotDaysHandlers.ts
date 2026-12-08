// Mock handler for docs/api-contract.md → Hot days (owner request 2026-12-08). Computed from the
// mock offers with the contract's rules: every non-deleted offer, any status, grouped by its
// event date; only dates with at least HOT_DAY_MIN_OFFERS offers. Gigs do not count.
import { http, HttpResponse } from 'msw';
import type { FieldCode } from '../api/enums';
import type { HotDay } from '../api/types';
import { db } from './data';
import { currentPartner, unauthenticated, validationError } from './util';

/** Same constant as the backend. */
export const HOT_DAY_MIN_OFFERS = 3;
/** Longest allowed range (`to − from`, in days). */
export const HOT_DAY_MAX_RANGE_DAYS = 400;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` that is a real calendar date (no time zone math). */
function isCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Hot dates in the inclusive range, ascending. */
export function hotDaysIn(from: string, to: string): HotDay[] {
  const counts = new Map<string, number>();
  for (const offer of db.offers.offers) {
    if (offer.deletedAt !== null || offer.eventDate < from || offer.eventDate > to) continue;
    counts.set(offer.eventDate, (counts.get(offer.eventDate) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, n]) => n >= HOT_DAY_MIN_OFFERS)
    .map(([date, offerCount]) => ({ date, offerCount }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export const hotDaysHandlers = [
  http.get('/api/hot-days', ({ request }) => {
    if (!currentPartner()) return unauthenticated();
    const params = new URL(request.url).searchParams;
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    const fields: Record<string, FieldCode> = {};
    if (!from) fields.from = 'REQUIRED';
    else if (!isCalendarDate(from)) fields.from = 'INVALID_VALUE';
    if (!to) fields.to = 'REQUIRED';
    else if (!isCalendarDate(to)) fields.to = 'INVALID_VALUE';
    if (Object.keys(fields).length === 0) {
      const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
      // from > to, or a range longer than 400 days: the end of the range is wrong.
      if (days < 0 || days > HOT_DAY_MAX_RANGE_DAYS) fields.to = 'INVALID_VALUE';
    }
    if (Object.keys(fields).length > 0) return validationError(fields);
    return HttpResponse.json(hotDaysIn(from, to));
  }),
];
