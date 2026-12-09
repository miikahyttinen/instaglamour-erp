// Special hot offer dates (contract "Special hot offer dates: juhannus and itsenäisyyspäivän aatto",
// owner request 2026-12-09). A pure calendar rule, no API: on the new-offer form these dates show
// the hot-offer badge even with fewer than 3 offers. No year limit (tested for 2027–2076).

export type SpecialOfferDay = 'MIDSUMMER_FRIDAY' | 'MIDSUMMER_SATURDAY' | 'INDEPENDENCE_EVE';

/** Emoji in front of each special day's name (same in FI and EN; hidden from screen readers). */
export const SPECIAL_OFFER_DAY_EMOJI: Record<SpecialOfferDay, string> = {
  MIDSUMMER_FRIDAY: '🔥🥂',
  MIDSUMMER_SATURDAY: '🔥🥂',
  INDEPENDENCE_EVE: '🔥🇫🇮',
};

/**
 * Which special hot offer date `isoDate` ("YYYY-MM-DD") is, or null (also for anything that is not
 * a complete calendar date). The weekday is computed in UTC from the calendar date, so the result
 * does not depend on the browser's time zone.
 * - Juhannusperjantai: the Friday between 19 and 25 June; Juhannuslauantai: the Saturday after it
 *   (20–26 June).
 * - Itsenäisyyspäivän aatto: 5 December, only when 6 December is Monday–Friday.
 */
export function specialOfferDay(isoDate: string): SpecialOfferDay | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const weekday = (d: number) => new Date(Date.UTC(year, month - 1, d)).getUTCDay(); // 0 = Sunday
  if (month === 6) {
    if (day >= 19 && day <= 25 && weekday(day) === 5) return 'MIDSUMMER_FRIDAY';
    if (day >= 20 && day <= 26 && weekday(day) === 6) return 'MIDSUMMER_SATURDAY';
    return null;
  }
  if (month === 12 && day === 5) {
    const independenceDay = weekday(6);
    return independenceDay >= 1 && independenceDay <= 5 ? 'INDEPENDENCE_EVE' : null;
  }
  return null;
}
