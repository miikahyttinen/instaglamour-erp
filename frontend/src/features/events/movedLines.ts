import type { TFunction } from 'i18next';
import type { EventSummary, EventUpdateResponse, Partner } from '../../api/types';
import type { RoleNamer } from '../../reference/roleNames';

/**
 * BR-027 lines moved by a seller / producer change made in the event list (TASK-206), as
 * "Myynti: Partner A → Partner C". The list has no cost lines of the event before the change: a
 * moved line was the old seller's (SALES) / producer's (PRODUCTION), and is now the new one's.
 */
export function listMovedLineTexts(
  t: TFunction,
  roleName: RoleNamer,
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
      type: line ? roleName(line.type) : '–',
      from: nameOf(fromId),
      to: nameOfPerson(line?.personId),
    });
  });
}
