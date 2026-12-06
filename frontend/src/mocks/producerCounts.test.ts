// Mock yearSummary.producerCounts (contract "Producer counts per quarter", TASK-203). Synthetic data.
import { describe, expect, it } from 'vitest';
import { db } from './data';
import { producerCounts } from './eventStore';
import { addMockEvent, TEST_YEAR } from '../test/eventFixtures';

const P = {
  b: { id: 'p-b', name: 'Partner B', active: true },
  a: { id: 'p-a', name: 'Partner A', active: true },
  gone: { id: 'p-gone', name: 'Partner D', active: false },
  goneIdle: { id: 'p-idle', name: 'Partner C', active: false },
};

describe('producerCounts (mock)', () => {
  it('counts non-deleted SOLD events of the year per producer and quarter; rows = active + inactive with events, by name', () => {
    addMockEvent({ startDate: `${TEST_YEAR}-02-01`, producerId: P.a.id });
    addMockEvent({ startDate: `${TEST_YEAR}-07-01`, producerId: P.a.id });
    addMockEvent({ startDate: `${TEST_YEAR}-09-30`, producerId: P.gone.id });
    addMockEvent({ startDate: `${TEST_YEAR}-10-01`, producerId: P.gone.id });
    addMockEvent({ startDate: `${TEST_YEAR}-11-01`, producerId: P.goneIdle.id }).status = 'CANCELLED';
    addMockEvent({ startDate: `${TEST_YEAR}-11-02`, producerId: P.b.id }).deletedAt = `${TEST_YEAR}-11-03T08:00:00Z`;
    addMockEvent({ startDate: `${TEST_YEAR - 1}-12-31`, producerId: P.b.id });

    const counts = producerCounts(db.events, TEST_YEAR, Object.values(P));
    expect(counts).toEqual({
      partners: [
        { partnerId: P.a.id, quarters: [1, 0, 1, 0], total: 2 },
        { partnerId: P.b.id, quarters: [0, 0, 0, 0], total: 0 },
        { partnerId: P.gone.id, quarters: [0, 0, 1, 1], total: 2 },
      ],
      quarterTotals: [1, 0, 2, 1],
      grandTotal: 4,
    });
  });
});
