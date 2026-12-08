import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { rootKeys } from '../../api/cache';
import { hotDaysApi } from '../../api/endpoints';
import type { HotDay, IsoDate } from '../../api/types';

// Hot days (contract "Hot days", owner request 2026-12-08): a date with ≥ 3 non-deleted offers.
// Every query starts with ['hot-days'] (rootKeys.hotDays); offer changes invalidate the root
// (refreshAfterOfferChange).
export const hotDayKeys = {
  all: rootKeys.hotDays,
  range: (from: IsoDate, to: IsoDate) => [...rootKeys.hotDays, from, to] as const,
};

/** Query of one year's hot dates (Jan 1 – Dec 31); the same key for every list (shared cache). */
function yearQuery(year: number) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  return { queryKey: hotDayKeys.range(from, to), queryFn: () => hotDaysApi.list({ from, to }) };
}

/** Hot dates of a year (Jan 1 – Dec 31) → offer count per date. One request per year. */
export function useHotDaysOfYear(year: number): Map<IsoDate, number> {
  const { data } = useQuery(yearQuery(year));
  return useMemo(() => new Map((data ?? []).map((d) => [d.date, d.offerCount])), [data]);
}

/**
 * Hot dates of every year of `dates` (Tarjoukset list: the offers' event dates) → offer count per
 * date. One request per distinct year, the same cache entries as `useHotDaysOfYear`. A year that
 * is loading or failed adds nothing.
 */
export function useHotDaysOfDates(dates: readonly string[]): Map<IsoDate, number> {
  const years = useMemo(
    () => [...new Set(dates.filter(isFullDate).map((d) => Number(d.slice(0, 4))))].sort((a, b) => a - b),
    [dates],
  );
  return useQueries({
    queries: years.map(yearQuery),
    combine: mergeYears,
  });
}

/** Module-level (stable) so useQueries memoises the combined map between renders. */
function mergeYears(results: { data?: HotDay[] }[]): Map<IsoDate, number> {
  const map = new Map<IsoDate, number>();
  for (const r of results) for (const d of r.data ?? []) map.set(d.date, d.offerCount);
  return map;
}

/** A complete date from a date input (partial years while typing, e.g. "0002-…", are skipped). */
export function isFullDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0, 4)) >= 1900;
}

/**
 * The hot day of one date (`from = to = date`), or null while loading, on error, when the date is
 * empty / incomplete, or when the date is not hot.
 */
export function useHotDay(date: string): HotDay | null {
  const enabled = isFullDate(date);
  const { data } = useQuery({
    queryKey: hotDayKeys.range(date, date),
    queryFn: () => hotDaysApi.list({ from: date, to: date }),
    enabled,
  });
  if (!enabled || !data) return null;
  return data.find((d) => d.date === date) ?? null;
}
