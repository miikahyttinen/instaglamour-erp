/**
 * Hot days (docs/api-contract.md "Hot days (owner request 2026-12-08)"; TASK-069): a date with at
 * least HOT_DAY_MIN_OFFERS offers on it. Every non-deleted offer counts, whatever its status (open,
 * won, lost, expired). Gigs do not count. `eventDate` is a calendar date: no time zone math.
 */
import type { Db } from '../db.js';
import { dateFromIso, isoFromDate } from '../domain/dates.js';

/** A date is hot when at least this many offers have it as their event date. */
export const HOT_DAY_MIN_OFFERS = 3;

/** Longest allowed `to - from` span in days (a full year plus a margin). */
export const HOT_DAYS_MAX_RANGE_DAYS = 400;

export interface HotDay {
  date: string;
  offerCount: number;
}

/** Hot days in the inclusive range [from, to] (`YYYY-MM-DD`), ascending. One grouped query. */
export async function findHotDays(db: Db, from: string, to: string): Promise<HotDay[]> {
  const groups = await db.offer.groupBy({
    by: ['eventDate'],
    where: { deletedAt: null, eventDate: { gte: dateFromIso(from), lte: dateFromIso(to) } },
    _count: { _all: true },
    having: { eventDate: { _count: { gte: HOT_DAY_MIN_OFFERS } } },
    orderBy: { eventDate: 'asc' },
  });
  return groups.map((g) => ({ date: isoFromDate(g.eventDate), offerCount: g._count._all }));
}
