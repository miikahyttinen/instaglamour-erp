import { useTranslation } from 'react-i18next';
import type { HotDayKind } from '../../api/types';
import { StatusTag } from '../../components/StatusTag';
import { useHotDayCount } from './queries';
import './hotDays.css';

/**
 * "Kuuma päivä 🔥" next to a date field when the chosen date already is a hot day. `kind`:
 * `events` (new gig, convert dialog: "N keikkaa") or `offers` (new offer: "N tarjousta").
 * Nothing while loading, on error or when not hot. The live region is always rendered (empty =
 * no height), so a screen reader hears the badge when the date changes.
 */
export function HotDayBadge({ date, kind }: { date: string; kind: HotDayKind }) {
  const { t } = useTranslation();
  const count = useHotDayCount(date, kind);
  return (
    <div className="hot-day-badge" aria-live="polite">
      {count !== null && (
        <>
          <StatusTag tone="warn">{t('hotDays.badge')}</StatusTag>
          <span className="hot-day-count">
            {kind === 'events' ? t('hotDays.events', { count }) : t('hotDays.offers', { count })}
          </span>
        </>
      )}
    </div>
  );
}
