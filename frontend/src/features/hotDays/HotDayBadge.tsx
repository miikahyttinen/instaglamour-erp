import { useTranslation } from 'react-i18next';
import type { HotDayKind } from '../../api/types';
import { StatusTag } from '../../components/StatusTag';
import { useHotDay } from './queries';
import { SPECIAL_OFFER_DAY_EMOJI, specialOfferDay } from './specialOfferDays';
import './hotDays.css';

/**
 * "Kuuma päivä 🔥" next to a date field when the chosen date already is a hot day. `kind`: `events`
 * (new gig, convert dialog: the effective gig rule, "N keikkaa"; a date marked hot by hand says
 * "Merkitty kuumaksi" instead) or `offers` (new offer: the automatic "hot offer date" rule, "N
 * tarjousta"; marks never apply). Nothing while loading, on error or when not hot. The live region
 * is always rendered (empty = no height), so a screen reader hears the badge when the date changes.
 *
 * `offers` only (TASK-221): a special hot offer date (juhannusperjantai / -lauantai,
 * itsenäisyyspäivän aatto) always shows its own tag, e.g. "Juhannusperjantai 🔥🥂" (the emoji after
 * the name are hidden from screen readers, the name is the text), followed by "· N tarjousta" when
 * the date also has ≥ 3 offers.
 */
export function HotDayBadge({ date, kind }: { date: string; kind: HotDayKind }) {
  const { t } = useTranslation();
  const hot = useHotDay(date, kind);
  const special = kind === 'offers' ? specialOfferDay(date) : null;
  if (special) {
    return (
      <div className="hot-day-badge" aria-live="polite">
        <StatusTag tone="warn" className="hot-day-special">
          <span>{t(`hotDays.special.${special}`)}</span>{' '}
          <span aria-hidden="true">{SPECIAL_OFFER_DAY_EMOJI[special]}</span>
        </StatusTag>{' '}
        {hot !== null && <span className="hot-day-count">{t('hotDays.specialOffers', { count: hot.count })}</span>}
      </div>
    );
  }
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
