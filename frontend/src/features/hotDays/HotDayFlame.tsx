import { useTranslation } from 'react-i18next';
import './hotDays.css';

/**
 * 🔥 after a gig's start date that is a hot day (Keikat list only; ≥ 3 sold gigs). Tooltip and
 * accessible name "Kuuma päivä: N keikkaa". In the table (≥ 600 px) it takes no width of its own, so the date column does
 * not get wider (hotDays.css).
 */
export function HotDayFlame({ count }: { count: number }) {
  const { t } = useTranslation();
  const label = t('hotDays.flame', { count });
  return (
    <span className="hot-day-flame-slot">
      <span className="hot-day-flame" role="img" aria-label={label} title={label}>
        🔥
      </span>
    </span>
  );
}

/** 🔥 after `date` when it is in `hotDays` (date → gig count); nothing otherwise. */
export function HotDayFlameOf({ date, hotDays }: { date: string; hotDays: ReadonlyMap<string, number> }) {
  const count = hotDays.get(date);
  return count === undefined ? null : <HotDayFlame count={count} />;
}
