import { useTranslation } from 'react-i18next';
import './hotDays.css';

/**
 * 🔥 after a date that is a hot day (Keikat list). Tooltip and accessible name "Kuuma päivä:
 * N tarjousta". In the table (≥ 600 px) it takes no width of its own, so the date column does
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
