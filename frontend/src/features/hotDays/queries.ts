import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { rootKeys } from '../../api/cache';
import { hotDaysApi } from '../../api/endpoints';
import type { HotDayKind, IsoDate } from '../../api/types';

// Hot days (contract "Hot days count gigs, not offers", 2026-12-09).
// - kind=events: a date with ≥ 3 non-deleted SOLD gigs (Keikat list, new-gig form, convert dialog).
//   Queries under rootKeys.hotEventDays; gig changes and convert invalidate it (invalidateYearData).
// - kind=offers: a date with ≥ 3 non-deleted offers (new-offer form only). Queries under
//   rootKeys.hotOfferDays; offer changes invalidate it (refreshAfterOfferChange).
export const hotDayKeys = {
  root: (kind: HotDayKind) => (kind === 'events' ? rootKeys.hotEventDays : rootKeys.hotOfferDays),
  range: (kind: HotDayKind, from: IsoDate, to: IsoDate) => [...hotDayKeys.root(kind), from, to] as const,
};

/** Hot dates of `kind` in the inclusive range → count per date (gigs or offers). */
async function fetchCounts(kind: HotDayKind, from: IsoDate, to: IsoDate): Promise<[IsoDate, number][]> {
  if (kind === 'events') return (await hotDaysApi.events({ from, to })).map((d) => [d.date, d.eventCount]);
  return (await hotDaysApi.offers({ from, to })).map((d) => [d.date, d.offerCount]);
}

/** Keikat list: the year's (Jan 1 – Dec 31) hot gig dates → gig count per date. One request. */
export function useHotDaysOfYear(year: number): Map<IsoDate, number> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const { data } = useQuery({
    queryKey: hotDayKeys.range('events', from, to),
    queryFn: () => fetchCounts('events', from, to),
  });
  return useMemo(() => new Map(data ?? []), [data]);
}

/** A complete date from a date input (partial years while typing, e.g. "0002-…", are skipped). */
export function isFullDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900;
}

/**
 * The count (gigs or offers, by `kind`) when `date` is a hot day (`from = to = date`); null while
 * loading, on error, when the date is empty / incomplete, or when the date is not hot.
 */
export function useHotDayCount(date: string, kind: HotDayKind): number | null {
  const enabled = isFullDate(date);
  const { data } = useQuery({
    queryKey: hotDayKeys.range(kind, date, date),
    queryFn: () => fetchCounts(kind, date, date),
    enabled,
  });
  if (!enabled || !data) return null;
  return data.find(([d]) => d === date)?.[1] ?? null;
}
