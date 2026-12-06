/**
 * `yearSummary.producerCounts` (docs/api-contract.md "Producer counts per quarter"): non-deleted SOLD
 * events of the year per producer per quarter. Pure function — no database access.
 */
import { businessDateIso } from './dates.js';

export type QuarterCounts = [number, number, number, number];

const QUARTERS = [0, 1, 2, 3] as const;

export interface ProducerCounts {
  partners: { partnerId: string; quarters: QuarterCounts; total: number }[];
  quarterTotals: QuarterCounts;
  grandTotal: number;
}

export interface ProducerCountEvent {
  status: string;
  deletedAt: Date | null;
  producerId: string;
  startDate: Date;
}

export interface ProducerCountPartner {
  id: string;
  active: boolean;
}

/** Year and quarter index (0 = Q1 … 3 = Q4) of a start date, in the business time zone (Europe/Helsinki). */
export function businessQuarter(startDate: Date): { year: number; quarter: 0 | 1 | 2 | 3 } {
  const iso = businessDateIso(startDate);
  const month = Number(iso.slice(5, 7)); // 1…12
  return { year: Number(iso.slice(0, 4)), quarter: Math.floor((month - 1) / 3) as 0 | 1 | 2 | 3 };
}

/**
 * @param events   the year's events (any status, deleted or not; only non-deleted SOLD ones in `year` count)
 * @param partners every partner, already in output order (partner name ascending)
 * Rows: every active partner (zeros included) + inactive partners with at least one counted event.
 */
export function producerCounts(
  year: number,
  events: readonly ProducerCountEvent[],
  partners: readonly ProducerCountPartner[],
): ProducerCounts {
  const byProducer = new Map<string, QuarterCounts>();
  for (const event of events) {
    if (event.status !== 'SOLD' || event.deletedAt !== null) continue;
    const { year: eventYear, quarter } = businessQuarter(event.startDate);
    if (eventYear !== year) continue;
    let counts = byProducer.get(event.producerId);
    if (!counts) byProducer.set(event.producerId, (counts = [0, 0, 0, 0]));
    counts[quarter] += 1;
  }

  const quarterTotals: QuarterCounts = [0, 0, 0, 0];
  const rows: ProducerCounts['partners'] = [];
  for (const partner of partners) {
    const counts = byProducer.get(partner.id);
    if (!counts && !partner.active) continue;
    const quarters: QuarterCounts = counts ?? [0, 0, 0, 0];
    for (const q of QUARTERS) quarterTotals[q] += quarters[q];
    rows.push({ partnerId: partner.id, quarters, total: quarters.reduce((sum, n) => sum + n, 0) });
  }
  return { partners: rows, quarterTotals, grandTotal: quarterTotals.reduce((sum, n) => sum + n, 0) };
}
