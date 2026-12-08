import { useQuery } from '@tanstack/react-query';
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

/** Hot dates of a year (Jan 1 – Dec 31) → offer count per date. One request per year. */
export function useHotDaysOfYear(year: number): Map<IsoDate, number> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const { data } = useQuery({
    queryKey: hotDayKeys.range(from, to),
    queryFn: () => hotDaysApi.list({ from, to }),
  });
  return useMemo(() => new Map((data ?? []).map((d) => [d.date, d.offerCount])), [data]);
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
