// Mock state of the manual hot-day marks (contract "Manual hot-day marks", 2026-12-09). No other
// imports, so data.ts can reset it without an import cycle.
import type { HotDayMark } from '../api/types';

/** Date → mark (`hot = true` forces hot, `false` forces not hot; no entry = automatic). */
export const hotDayMarks = new Map<string, HotDayMark>();

/** Resets the marks (called by resetMockDb). */
export function resetHotDayMarkStore(): void {
  hotDayMarks.clear();
}
