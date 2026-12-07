import type { TFunction } from 'i18next';
import type { EventSummary, EventUpdateResponse, Partner } from '../../api/types';
import { costTypeLabel } from '../../i18n/labels';

/**
 * BR-027 lines moved by a seller / producer change made in the event list (TASK-206), as
 * "Myynti: Partner A → Partner C". The list has no cost lines of the event before the change: a
 * moved line was the old seller's (SALES) / producer's (PRODUCTION), and is now the new one's.
 */
export function listMovedLineTexts(
  t: TFunction,
  result: EventUpdateResponse,
  before: Pick<EventSummary, 'sellerId' | 'producerId'>,
  partners: readonly Partner[] | undefined,
): string[] {
  const nameOf = (id: string | null | undefined) => partners?.find((p) => p.id === id)?.name ?? '–';
  const nameOfPerson = (personId: string | null | undefined) =>
    partners?.find((p) => p.personId === personId)?.name ?? '–';
  return result.movedCostLineIds.map((id) => {
    const line = result.event.costLines.find((l) => l.id === id);
    const fromId = line?.type === 'PRODUCTION' ? before.producerId : before.sellerId;
    return t('event.movedLine', {
      type: line ? costTypeLabel(t, line.type) : '–',
      from: nameOf(fromId),
      to: nameOfPerson(line?.personId),
    });
  });
}
