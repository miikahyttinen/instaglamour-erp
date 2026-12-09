// Special hot offer dates (TASK-221): the pure calendar rule.
import { describe, expect, it } from 'vitest';
import { specialOfferDay } from './specialOfferDays';

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Weekday by Zeller's congruence (independent of Date): 0 = Sunday … 6 = Saturday. */
function zellerWeekday(y: number, m: number, d: number): number {
  const mm = m < 3 ? m + 12 : m;
  const yy = m < 3 ? y - 1 : y;
  const k = yy % 100;
  const j = Math.floor(yy / 100);
  const h = (d + Math.floor((13 * (mm + 1)) / 5) + k + Math.floor(k / 4) + Math.floor(j / 4) + 5 * j) % 7; // 0 = Saturday
  return (h + 6) % 7;
}

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

describe('specialOfferDay', () => {
  const years = Array.from({ length: 50 }, (_, i) => 2027 + i);

  it.each(years)('%i: one juhannusperjantai (Fri 19–25.6.), the next day juhannuslauantai, 5.12. only when 6.12. is Mon–Fri', (y) => {
    const found: [string, string][] = [];
    for (let m = 1; m <= 12; m++) {
      for (let d = 1; d <= daysIn(y, m); d++) {
        const kind = specialOfferDay(iso(y, m, d));
        if (kind) found.push([iso(y, m, d), kind]);
      }
    }
    const fridays = [19, 20, 21, 22, 23, 24, 25].filter((d) => zellerWeekday(y, 6, d) === 5);
    expect(fridays).toHaveLength(1);
    const fri = fridays[0]!;
    const expected: [string, string][] = [
      [iso(y, 6, fri), 'MIDSUMMER_FRIDAY'],
      [iso(y, 6, fri + 1), 'MIDSUMMER_SATURDAY'],
    ];
    const independenceDay = zellerWeekday(y, 12, 6);
    if (independenceDay >= 1 && independenceDay <= 5) expected.push([iso(y, 12, 5), 'INDEPENDENCE_EVE']);
    expect(found).toEqual(expected);
  });

  it.each([
    [2027, 25, true],
    [2031, 20, false],
    [2037, 19, false],
    [2041, 21, true],
    [2046, 22, true],
  ] as const)('%i: juhannus %i.6. / next day, 5.12. special: %s', (y, fri, eve) => {
    expect(specialOfferDay(iso(y, 6, fri))).toBe('MIDSUMMER_FRIDAY');
    expect(specialOfferDay(iso(y, 6, fri + 1))).toBe('MIDSUMMER_SATURDAY');
    expect(specialOfferDay(iso(y, 6, fri - 1))).toBeNull();
    expect(specialOfferDay(iso(y, 6, fri + 2))).toBeNull();
    expect(specialOfferDay(iso(y, 12, 5))).toBe(eve ? 'INDEPENDENCE_EVE' : null);
    expect(specialOfferDay(iso(y, 12, 6))).toBeNull();
  });

  it('2027: 6.12. is a Monday, so 5.12. (a Sunday) is special', () => {
    expect(zellerWeekday(2027, 12, 6)).toBe(1);
    expect(specialOfferDay('2027-12-05')).toBe('INDEPENDENCE_EVE');
  });

  it('incomplete or malformed values → null', () => {
    for (const v of ['', '2027-6-25', '2027-06-25T00:00', '0002-06', 'x', '25.6.2027']) expect(specialOfferDay(v)).toBeNull();
  });

  it('does not depend on the time zone', () => {
    const original = process.env.TZ;
    try {
      for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/Helsinki']) {
        process.env.TZ = tz;
        expect(specialOfferDay('2027-06-25')).toBe('MIDSUMMER_FRIDAY');
        expect(specialOfferDay('2027-06-26')).toBe('MIDSUMMER_SATURDAY');
        expect(specialOfferDay('2027-12-05')).toBe('INDEPENDENCE_EVE');
      }
    } finally {
      process.env.TZ = original;
    }
  });
});
