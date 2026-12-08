import { describe, expect, it } from 'vitest';
import type { EventDetail, EventUpdateResponse, Partner } from '../../api/types';
import i18n from '../../i18n';
import { costTypeName } from '../../reference/roleNames';
import { listMovedLineTexts } from './movedLines';

const partners = [
  { id: 'pa', personId: 'person-a', name: 'Partner A' },
  { id: 'pb', personId: 'person-b', name: 'Partner B' },
] as Partner[];

describe('listMovedLineTexts (TASK-206)', () => {
  it('names each moved line: old seller / producer → the line person now', () => {
    const result = {
      event: {
        costLines: [
          { id: 's1', type: 'SALES', personId: 'person-b' },
          { id: 'p1', type: 'PRODUCTION', personId: 'person-a' },
        ],
      } as unknown as EventDetail,
      movedCostLineIds: ['s1', 'p1'],
    } as EventUpdateResponse;
    const t = i18n.getFixedT('fi');
    const roleName = (code: string) => costTypeName(t, [], code, 'fi');
    const before = { sellerId: 'pa', producerId: 'pb' };
    expect(listMovedLineTexts(t, roleName, result, before, partners)).toEqual([
      'Myynti: Partner A → Partner B',
      'Tuotanto: Partner B → Partner A',
    ]);
    expect(listMovedLineTexts(t, roleName, { ...result, movedCostLineIds: [] }, before, partners)).toEqual([]);
  });
});
