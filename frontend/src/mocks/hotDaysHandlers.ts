// Mock handler for docs/api-contract.md → "Hot days count gigs, not offers" (2026-12-09).
// kind=events (default): non-deleted SOLD gigs grouped by start date, ≥ HOT_DAY_MIN_EVENTS.
// kind=offers (new-offer form only): every non-deleted offer, any status, grouped by its event
// date, ≥ HOT_DAY_MIN_OFFERS.
import { http, HttpResponse } from 'msw';
import type { FieldCode } from '../api/enums';
import type { HotDay, HotDayKind, HotOfferDay } from '../api/types';
import { db } from './data';
import { currentPartner, unauthenticated, validationError } from './util';

/** Same constants as the backend. */
export const HOT_DAY_MIN_EVENTS = 3;
export const HOT_DAY_MIN_OFFERS = 3;
const KINDS: readonly string[] = ['events', 'offers'] satisfies HotDayKind[];
/** Longest allowed range (`to − from`, in days). */
export const HOT_DAY_MAX_RANGE_DAYS = 400;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` that is a real calendar date (no time zone math). */
function isCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Dates in [from, to] that occur at least `min` times → count, ascending. */
function hotDates(dates: Iterable<string>, from: string, to: string, min: number): [string, number][] {
  const counts = new Map<string, number>();
  for (const date of dates) {
    if (date < from || date > to) continue;
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= min).sort(([a], [b]) => a.localeCompare(b));
}

/** kind=events: dates with ≥ 3 non-deleted SOLD gigs (by start date) in the inclusive range. */
export function hotDaysIn(from: string, to: string): HotDay[] {
  const starts = db.events.events.filter((e) => e.deletedAt === null && e.status === 'SOLD').map((e) => e.startDate);
  return hotDates(starts, from, to, HOT_DAY_MIN_EVENTS).map(([date, eventCount]) => ({ date, eventCount }));
}

/** kind=offers: dates with ≥ 3 non-deleted offers (any status, by event date) in the inclusive range. */
export function hotOfferDaysIn(from: string, to: string): HotOfferDay[] {
  const dates = db.offers.offers.filter((o) => o.deletedAt === null).map((o) => o.eventDate);
  return hotDates(dates, from, to, HOT_DAY_MIN_OFFERS).map(([date, offerCount]) => ({ date, offerCount }));
}

export const hotDaysHandlers = [
  http.get('/api/hot-days', ({ request }) => {
    if (!currentPartner()) return unauthenticated();
    const params = new URL(request.url).searchParams;
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    const kind = params.get('kind') ?? 'events';
    const fields: Record<string, FieldCode> = {};
    if (!from) fields.from = 'REQUIRED';
    else if (!isCalendarDate(from)) fields.from = 'INVALID_VALUE';
    if (!to) fields.to = 'REQUIRED';
    else if (!isCalendarDate(to)) fields.to = 'INVALID_VALUE';
    if (!KINDS.includes(kind)) fields.kind = 'INVALID_VALUE';
    if (!fields.from && !fields.to) {
      const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
      // from > to, or a range longer than 400 days: the end of the range is wrong.
      if (days < 0 || days > HOT_DAY_MAX_RANGE_DAYS) fields.to = 'INVALID_VALUE';
    }
    if (Object.keys(fields).length > 0) return validationError(fields);
    return HttpResponse.json(kind === 'offers' ? hotOfferDaysIn(from, to) : hotDaysIn(from, to));
  }),
];
