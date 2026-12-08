import { useTranslation } from 'react-i18next';
import { StatusTag } from '../../components/StatusTag';
import { useHotDay } from './queries';
import './hotDays.css';

/**
 * "Kuuma päivä 🔥" + "N tarjousta" next to a date field (new offer, new gig, convert dialog)
 * when the chosen date already is a hot day. Nothing while loading, on error or when not hot.
 * The live region is always rendered (empty = no height), so a screen reader hears the badge
 * when the date changes.
 */
export function HotDayBadge({ date }: { date: string }) {
  const { t } = useTranslation();
  const hot = useHotDay(date);
  return (
    <div className="hot-day-badge" aria-live="polite">
      {hot && (
        <>
          <StatusTag tone="warn">{t('hotDays.badge')}</StatusTag>
          <span className="hot-day-count">{t('hotDays.offers', { count: hot.offerCount })}</span>
        </>
      )}
    </div>
  );
}
