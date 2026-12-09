import { useTranslation } from 'react-i18next';
import type { HotDayInfo } from './queries';
import './hotDays.css';

/**
 * 🔥 after a gig's start date that is a hot day (Keikat list only). Tooltip and accessible name:
 * "Kuuma päivä: N keikkaa" (automatic, ≥ 3 sold gigs) or "Kuuma päivä (merkitty)" (a partner marked
 * it hot). In the table (≥ 600 px) it takes no width of its own, so the date column does not get
 * wider (hotDays.css).
 */
export function HotDayFlame({ count, source }: HotDayInfo) {
  const { t } = useTranslation();
  const label = source === 'MANUAL' ? t('hotDays.flameMarked') : t('hotDays.flame', { count });
  return (
    <span className="hot-day-flame-slot">
      <span className="hot-day-flame" role="img" aria-label={label} title={label}>
        🔥
      </span>
    </span>
  );
}

/** 🔥 after `date` when it is in `hotDays` (date → count and source); nothing otherwise. */
export function HotDayFlameOf({ date, hotDays }: { date: string; hotDays: ReadonlyMap<string, HotDayInfo> }) {
  const info = hotDays.get(date);
  return info === undefined ? null : <HotDayFlame {...info} />;
}
