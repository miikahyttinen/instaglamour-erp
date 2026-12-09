import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { rootKeys } from '../../api/cache';
import { hotDaysApi } from '../../api/endpoints';
import type { HotDayKind, HotDaySource, IsoDate } from '../../api/types';

// Hot days (contracts "Hot days count gigs, not offers" and "Manual hot-day marks", 2026-12-09).
// - kind=events: a date with ≥ 3 non-deleted SOLD gigs (Keikat list, new-gig form, convert dialog).
//   Queries under rootKeys.hotEventDays; gig changes and convert invalidate it (invalidateYearData).
// - kind=offers: a date with ≥ 3 non-deleted offers (new-offer form only). Queries under
//   rootKeys.hotOfferDays; offer changes invalidate it (refreshAfterOfferChange).
// - A manual mark overrides the gig rule only (the server applies it; items carry `source`); the
//   offer rule ("hot offer date") is never affected. Marks are queried under rootKeys.hotDayMarks;
//   setting / removing one refetches the gig hot days and the marks (owner 2026-12-09).
export const hotDayKeys = {
  root: (kind: HotDayKind) => (kind === 'events' ? rootKeys.hotEventDays : rootKeys.hotOfferDays),
  range: (kind: HotDayKind, from: IsoDate, to: IsoDate) => [...hotDayKeys.root(kind), from, to] as const,
  marks: (from: IsoDate, to: IsoDate) => [...rootKeys.hotDayMarks, from, to] as const,
};

/** A hot date: the real count (gigs or offers; may be < 3 when marked) and why it is hot. */
export interface HotDayInfo {
  count: number;
  source: HotDaySource;
}

/** Effective hot dates of `kind` in the inclusive range → count and source per date. */
async function fetchHotDays(kind: HotDayKind, from: IsoDate, to: IsoDate): Promise<[IsoDate, HotDayInfo][]> {
  if (kind === 'events') {
    return (await hotDaysApi.events({ from, to })).map((d) => [d.date, { count: d.eventCount, source: d.source }]);
  }
  return (await hotDaysApi.offers({ from, to })).map((d) => [d.date, { count: d.offerCount, source: d.source }]);
}

const yearRange = (year: number) => ({ from: `${year}-01-01`, to: `${year}-12-31` });

/** Keikat list: the year's (Jan 1 – Dec 31) hot gig dates → count and source. One request. */
export function useHotDaysOfYear(year: number): Map<IsoDate, HotDayInfo> {
  const { from, to } = yearRange(year);
  const { data } = useQuery({
    queryKey: hotDayKeys.range('events', from, to),
    queryFn: () => fetchHotDays('events', from, to),
  });
  return useMemo(() => new Map(data ?? []), [data]);
}

/** Keikat list menu: the year's manual marks → `hot` per marked date. One request. */
export function useHotDayMarksOfYear(year: number): Map<IsoDate, boolean> {
  const { from, to } = yearRange(year);
  const { data } = useQuery({
    queryKey: hotDayKeys.marks(from, to),
    queryFn: () => hotDaysApi.marks({ from, to }),
  });
  return useMemo(() => new Map((data ?? []).map((m) => [m.date, m.hot])), [data]);
}

/** What the hot-day menu does to a date: mark hot, mark not hot, or back to automatic. */
export type HotDayMarkAction = 'hot' | 'notHot' | 'reset';

/** Sets (PUT) or removes (DELETE) a date's mark, then refetches the gig hot days and the marks. */
export function useHotDayMarkMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ date, action }: { date: IsoDate; action: HotDayMarkAction }): Promise<void> => {
      if (action === 'reset') await hotDaysApi.clearMark(date);
      else await hotDaysApi.setMark(date, action === 'hot');
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: rootKeys.hotEventDays }),
        queryClient.invalidateQueries({ queryKey: rootKeys.hotDayMarks }),
      ]),
  });
}

/** A complete date from a date input (partial years while typing, e.g. "0002-…", are skipped). */
export function isFullDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900;
}

/**
 * Count and source (gigs or offers, by `kind`) when `date` is a hot day (`from = to = date`); null
 * while loading, on error, when the date is empty / incomplete, or when the date is not hot.
 */
export function useHotDay(date: string, kind: HotDayKind): HotDayInfo | null {
  const enabled = isFullDate(date);
  const { data } = useQuery({
    queryKey: hotDayKeys.range(kind, date, date),
    queryFn: () => fetchHotDays(kind, date, date),
    enabled,
  });
  if (!enabled || !data) return null;
  return data.find(([d]) => d === date)?.[1] ?? null;
}
