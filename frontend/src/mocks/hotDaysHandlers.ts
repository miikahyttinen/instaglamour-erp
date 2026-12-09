// Mock handler for docs/api-contract.md → "Hot days count gigs, not offers" and "Manual hot-day
// marks" (2026-12-09).
// kind=events (default): non-deleted SOLD gigs grouped by start date, ≥ HOT_DAY_MIN_EVENTS.
// kind=offers (new-offer form only): every non-deleted offer, any status, grouped by its event
// date, ≥ HOT_DAY_MIN_OFFERS.
// A manual mark overrides the gig rule only (kind=events): hot=true → listed (source MANUAL, real
// count, maybe < 3), hot=false → never listed; no mark → automatic (source AUTO). The offer rule
// ("hot offer date") is never affected by marks: always AUTO (owner 2026-12-09).
import { http, HttpResponse } from 'msw';
import type { FieldCode } from '../api/enums';
import type { HotDay, HotDayKind, HotDayMark, HotDaySource, HotOfferDay } from '../api/types';
import { db } from './data';
import { hotDayMarks } from './hotDayMarkStore';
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

/**
 * Hot dates in [from, to] → [date, real count, source], ascending. With `marks`: marked hot
 * (MANUAL), else at least `min` occurrences and not marked not hot (AUTO). Without: at least `min`.
 */
function hotDates(
  dates: Iterable<string>,
  from: string,
  to: string,
  min: number,
  marks: ReadonlyMap<string, HotDayMark> = new Map(),
): [string, number, HotDaySource][] {
  const counts = new Map<string, number>();
  for (const date of dates) {
    if (date < from || date > to) continue;
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  const result: [string, number, HotDaySource][] = [];
  for (const [date, n] of counts) {
    if (!marks.has(date) && n >= min) result.push([date, n, 'AUTO']);
  }
  for (const mark of marks.values()) {
    if (mark.hot && mark.date >= from && mark.date <= to) result.push([mark.date, counts.get(mark.date) ?? 0, 'MANUAL']);
  }
  return result.sort(([a], [b]) => a.localeCompare(b));
}

/** kind=events: effective hot dates (marks applied) by non-deleted SOLD gigs (by start date) in the inclusive range. */
export function hotDaysIn(from: string, to: string): HotDay[] {
  const starts = db.events.events.filter((e) => e.deletedAt === null && e.status === 'SOLD').map((e) => e.startDate);
  return hotDates(starts, from, to, HOT_DAY_MIN_EVENTS, hotDayMarks).map(([date, eventCount, source]) => ({ date, eventCount, source }));
}

/** kind=offers ("hot offer date"): ≥ 3 non-deleted offers (any status, by event date) in the inclusive range; marks never apply. */
export function hotOfferDaysIn(from: string, to: string): HotOfferDay[] {
  const dates = db.offers.offers.filter((o) => o.deletedAt === null).map((o) => o.eventDate);
  return hotDates(dates, from, to, HOT_DAY_MIN_OFFERS).map(([date, offerCount, source]) => ({ date, offerCount, source }));
}

/** `from` / `to` errors (REQUIRED / INVALID_VALUE; `to` also when from > to or the span > 400 days). */
function rangeErrors(params: URLSearchParams): { from: string; to: string; fields: Record<string, FieldCode> } {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const fields: Record<string, FieldCode> = {};
  if (!from) fields.from = 'REQUIRED';
  else if (!isCalendarDate(from)) fields.from = 'INVALID_VALUE';
  if (!to) fields.to = 'REQUIRED';
  else if (!isCalendarDate(to)) fields.to = 'INVALID_VALUE';
  if (!fields.from && !fields.to) {
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
    // from > to, or a range longer than 400 days: the end of the range is wrong.
    if (days < 0 || days > HOT_DAY_MAX_RANGE_DAYS) fields.to = 'INVALID_VALUE';
  }
  return { from, to, fields };
}

export const hotDaysHandlers = [
  http.get('/api/hot-days', ({ request }) => {
    if (!currentPartner()) return unauthenticated();
    const params = new URL(request.url).searchParams;
    const { from, to, fields } = rangeErrors(params);
    const kind = params.get('kind') ?? 'events';
    if (!KINDS.includes(kind)) fields.kind = 'INVALID_VALUE';
    if (Object.keys(fields).length > 0) return validationError(fields);
    return HttpResponse.json(kind === 'offers' ? hotOfferDaysIn(from, to) : hotDaysIn(from, to));
  }),

  // Before /api/hot-days/:date (which has no GET anyway).
  http.get('/api/hot-days/marks', ({ request }) => {
    if (!currentPartner()) return unauthenticated();
    const { from, to, fields } = rangeErrors(new URL(request.url).searchParams);
    if (Object.keys(fields).length > 0) return validationError(fields);
    const marks = [...hotDayMarks.values()]
      .filter((m) => m.date >= from && m.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date));
    return HttpResponse.json(marks);
  }),

  http.put('/api/hot-days/:date', async ({ request, params }) => {
    const me = currentPartner();
    if (!me) return unauthenticated();
    const date = String(params.date);
    const body = (await request.json().catch(() => null)) as { hot?: unknown } | null;
    const fields: Record<string, FieldCode> = {};
    if (!isCalendarDate(date)) fields.date = 'INVALID_VALUE';
    if (body === null || typeof body !== 'object' || body.hot === undefined || body.hot === null) fields.hot = 'REQUIRED';
    else if (typeof body.hot !== 'boolean') fields.hot = 'INVALID_VALUE';
    if (Object.keys(fields).length > 0) return validationError(fields);
    const mark: HotDayMark = { date, hot: body!.hot as boolean, setBy: me.id, setAt: new Date().toISOString() };
    hotDayMarks.set(date, mark);
    return HttpResponse.json(mark);
  }),

  http.delete('/api/hot-days/:date', ({ params }) => {
    if (!currentPartner()) return unauthenticated();
    const date = String(params.date);
    if (!isCalendarDate(date)) return validationError({ date: 'INVALID_VALUE' });
    hotDayMarks.delete(date);
    return new HttpResponse(null, { status: 204 });
  }),
];
