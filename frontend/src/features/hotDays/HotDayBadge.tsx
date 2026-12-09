import { useTranslation } from 'react-i18next';
import type { HotDayKind } from '../../api/types';
import { StatusTag } from '../../components/StatusTag';
import { useHotDay } from './queries';
import './hotDays.css';

/**
 * "Kuuma päivä 🔥" next to a date field when the chosen date already is a hot day (the effective
 * rule: a manual mark overrides the automatic one). `kind`: `events` (new gig, convert dialog:
 * "N keikkaa") or `offers` (new offer: "N tarjousta"); a date marked hot by hand says "Merkitty
 * kuumaksi" instead of the count. Nothing while loading, on error or when not hot. The live region
 * is always rendered (empty = no height), so a screen reader hears the badge when the date changes.
 */
export function HotDayBadge({ date, kind }: { date: string; kind: HotDayKind }) {
  const { t } = useTranslation();
  const hot = useHotDay(date, kind);
  let detail = '';
  if (hot?.source === 'MANUAL') detail = t('hotDays.badgeMarked');
  else if (hot) detail = kind === 'events' ? t('hotDays.events', { count: hot.count }) : t('hotDays.offers', { count: hot.count });
  return (
    <div className="hot-day-badge" aria-live="polite">
      {hot !== null && (
        <>
          <StatusTag tone="warn">{t('hotDays.badge')}</StatusTag>
          <span className="hot-day-count">{detail}</span>
        </>
      )}
    </div>
  );
}
