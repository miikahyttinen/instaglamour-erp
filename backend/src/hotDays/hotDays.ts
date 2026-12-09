/**
 * Hot days (docs/api-contract.md "Hot days count gigs, not offers (owner request 2026-12-09)"; TASK-070,
 * the offer rule from TASK-069). Two rules, chosen by `kind`:
 * - `events` (default): a date on which at least HOT_DAY_MIN_EVENTS gigs start. Only non-deleted SOLD
 *   events count (cancelled and deleted do not), by `startDate`; a multi-day gig counts on its start date only.
 * - `offers`: a date with at least HOT_DAY_MIN_OFFERS offers on it. Every non-deleted offer counts, whatever
 *   its status (open, won, lost, expired), by `eventDate`.
 * Dates are calendar dates: no time zone math.
 */
import type { Db } from '../db.js';
import { dateFromIso, isoFromDate } from '../domain/dates.js';

/** A date is hot (kind=events) when at least this many sold gigs start on it. */
export const HOT_DAY_MIN_EVENTS = 3;

/** A date is hot (kind=offers) when at least this many offers have it as their event date. */
export const HOT_DAY_MIN_OFFERS = 3;

/** Longest allowed `to - from` span in days (a full year plus a margin). */
export const HOT_DAYS_MAX_RANGE_DAYS = 400;

export const HOT_DAY_KINDS = ['events', 'offers'] as const;
export type HotDayKind = (typeof HOT_DAY_KINDS)[number];

export interface EventHotDay {
  date: string;
  eventCount: number;
}

export interface OfferHotDay {
  date: string;
  offerCount: number;
}

/** Gig hot days in the inclusive range [from, to] (`YYYY-MM-DD`), ascending. One grouped query. */
export async function findEventHotDays(db: Db, from: string, to: string): Promise<EventHotDay[]> {
  const groups = await db.event.groupBy({
    by: ['startDate'],
    where: {
      deletedAt: null,
      status: 'SOLD',
      startDate: { gte: dateFromIso(from), lte: dateFromIso(to) },
    },
    _count: { _all: true },
    having: { startDate: { _count: { gte: HOT_DAY_MIN_EVENTS } } },
    orderBy: { startDate: 'asc' },
  });
  return groups.map((g) => ({
    date: isoFromDate(g.startDate),
    eventCount: g._count._all,
  }));
}

/** Offer hot days in the inclusive range [from, to] (`YYYY-MM-DD`), ascending. One grouped query. */
export async function findOfferHotDays(db: Db, from: string, to: string): Promise<OfferHotDay[]> {
  const groups = await db.offer.groupBy({
    by: ['eventDate'],
    where: {
      deletedAt: null,
      eventDate: { gte: dateFromIso(from), lte: dateFromIso(to) },
    },
    _count: { _all: true },
    having: { eventDate: { _count: { gte: HOT_DAY_MIN_OFFERS } } },
    orderBy: { eventDate: 'asc' },
  });
  return groups.map((g) => ({
    date: isoFromDate(g.eventDate),
    offerCount: g._count._all,
  }));
}
