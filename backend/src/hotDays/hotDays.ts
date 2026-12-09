/**
 * Hot days (docs/api-contract.md "Hot days count gigs, not offers (owner request 2026-12-09)"; TASK-070,
 * the offer rule from TASK-069; manual marks from "Manual hot-day marks (owner request 2026-12-09)", TASK-071).
 * Two automatic rules, chosen by `kind`:
 * - `events` (default): a date on which at least HOT_DAY_MIN_EVENTS gigs start. Only non-deleted SOLD
 *   events count (cancelled and deleted do not), by `startDate`; a multi-day gig counts on its start date only.
 * - `offers`: a date with at least HOT_DAY_MIN_OFFERS offers on it. Every non-deleted offer counts, whatever
 *   its status (open, won, lost, expired), by `eventDate`.
 * A manual mark (`hot_day_mark`) overrides the gig rule (`events`) only for its date: `hot = true` lists
 * the date (source MANUAL, with its real count, even 0); `hot = false` hides it. Unmarked dates: source AUTO.
 * The offer rule ignores marks entirely (always source AUTO; owner 2026-12-09).
 * Dates are calendar dates: no time zone math.
 */
import type { Db } from '../db.js';
import { dateFromIso, isoFromDate } from '../domain/dates.js';
import type { HotDayMark as HotDayMarkRow } from '../generated/prisma/client.js';

/** A date is hot (kind=events) when at least this many sold gigs start on it. */
export const HOT_DAY_MIN_EVENTS = 3;

/** A date is hot (kind=offers) when at least this many offers have it as their event date. */
export const HOT_DAY_MIN_OFFERS = 3;

/** Longest allowed `to - from` span in days (a full year plus a margin). */
export const HOT_DAYS_MAX_RANGE_DAYS = 400;

export const HOT_DAY_KINDS = ['events', 'offers'] as const;
export type HotDayKind = (typeof HOT_DAY_KINDS)[number];

export type HotDaySource = 'AUTO' | 'MANUAL';

export interface EventHotDay {
  date: string;
  eventCount: number;
  source: HotDaySource;
}

export interface OfferHotDay {
  date: string;
  offerCount: number;
  source: HotDaySource;
}

/** API shape of a manual mark: `{ date, hot, setBy: partnerId, setAt }`. */
export interface HotDayMark {
  date: string;
  hot: boolean;
  setBy: string;
  setAt: Date;
}

export function toHotDayMarkDto(row: HotDayMarkRow): HotDayMark {
  return { date: isoFromDate(row.date), hot: row.hot, setBy: row.setById, setAt: row.setAt };
}

const rangeWhere = (from: string, to: string) => ({ gte: dateFromIso(from), lte: dateFromIso(to) });

/** Manual marks in the inclusive range [from, to], ascending by date. One query. */
export async function findHotDayMarks(db: Db, from: string, to: string): Promise<HotDayMark[]> {
  const rows = await db.hotDayMark.findMany({ where: { date: rangeWhere(from, to) }, orderBy: { date: 'asc' } });
  return rows.map(toHotDayMarkDto);
}

/**
 * Apply the effective rule to per-date counts (dates absent from `counts` have count 0):
 * mark hot → listed (MANUAL); mark not hot → omitted; no mark → listed when count ≥ threshold (AUTO).
 * Ascending by date.
 */
export function effectiveHotDays(
  counts: ReadonlyMap<string, number>,
  marks: readonly Pick<HotDayMark, 'date' | 'hot'>[],
  threshold: number,
): { date: string; count: number; source: HotDaySource }[] {
  const markByDate = new Map(marks.map((m) => [m.date, m.hot]));
  const dates = new Set([...counts.keys(), ...marks.filter((m) => m.hot).map((m) => m.date)]);
  const result: { date: string; count: number; source: HotDaySource }[] = [];
  for (const date of [...dates].sort()) {
    const count = counts.get(date) ?? 0;
    const mark = markByDate.get(date);
    if (mark === true) result.push({ date, count, source: 'MANUAL' });
    else if (mark === undefined && count >= threshold) result.push({ date, count, source: 'AUTO' });
  }
  return result;
}

/**
 * Gig hot days in the inclusive range [from, to] (`YYYY-MM-DD`), ascending. Two queries: per-date counts
 * of the whole range (at most ~400 groups; no HAVING, so forced-hot dates below the threshold get their
 * real count) and the marks of the range.
 */
export async function findEventHotDays(db: Db, from: string, to: string): Promise<EventHotDay[]> {
  const [groups, marks] = await Promise.all([
    db.event.groupBy({
      by: ['startDate'],
      where: { deletedAt: null, status: 'SOLD', startDate: rangeWhere(from, to) },
      _count: { _all: true },
      orderBy: { startDate: 'asc' },
    }),
    findHotDayMarks(db, from, to),
  ]);
  const counts = new Map(groups.map((g) => [isoFromDate(g.startDate), g._count._all]));
  return effectiveHotDays(counts, marks, HOT_DAY_MIN_EVENTS).map(({ date, count, source }) => ({
    date,
    eventCount: count,
    source,
  }));
}

/**
 * Offer hot days ("hot offer dates") in the inclusive range [from, to] (`YYYY-MM-DD`), ascending. Manual marks
 * never apply here (owner 2026-12-09, contract f6d2e6a): the plain automatic rule, always `source: AUTO`.
 * One grouped query.
 */
export async function findOfferHotDays(db: Db, from: string, to: string): Promise<OfferHotDay[]> {
  const groups = await db.offer.groupBy({
    by: ['eventDate'],
    where: { deletedAt: null, eventDate: rangeWhere(from, to) },
    _count: { _all: true },
    having: { eventDate: { _count: { gte: HOT_DAY_MIN_OFFERS } } },
    orderBy: { eventDate: 'asc' },
  });
  return groups.map((g) => ({ date: isoFromDate(g.eventDate), offerCount: g._count._all, source: 'AUTO' as const }));
}

/** Upsert the mark for one date (last writer wins); records the caller and the time. */
export async function setHotDayMark(db: Db, date: string, hot: boolean, partnerId: string): Promise<HotDayMark> {
  const data = { hot, setById: partnerId, setAt: new Date() };
  const row = await db.hotDayMark.upsert({ where: { date: dateFromIso(date) }, create: { date: dateFromIso(date), ...data }, update: data });
  return toHotDayMarkDto(row);
}

/** Remove the mark for one date (back to automatic). Idempotent: no mark is not an error. */
export async function clearHotDayMark(db: Db, date: string): Promise<void> {
  await db.hotDayMark.deleteMany({ where: { date: dateFromIso(date) } });
}
