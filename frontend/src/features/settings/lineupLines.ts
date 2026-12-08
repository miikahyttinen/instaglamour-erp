import type { TFunction } from 'i18next';
import { isConfiguredRole, type CostType } from '../../api/enums';
import type { LineupLine, LineupTemplate, ReferenceData } from '../../api/types';
import { withCurrentRoles, type RoleNamer } from '../../reference/roleNames';

/** Contract limits of a lineup. */
export const LINEUP_NAME_MAX = 500;
export const LINEUP_DESCRIPTION_MAX = 500;
export const LINEUP_LINES_MAX = 100;

export const lineNeedsDescription = (type: CostType) => type === 'OTHER' || type === 'OTHER_ROLE';

export const lineupTotalCents = (lines: readonly LineupLine[]) =>
  lines.reduce((sum, line) => sum + line.defaultCents, 0);

/** "Bass" / "Other cost (Description)". */
export function lineupLineLabel(roleName: RoleNamer, line: Pick<LineupLine, 'type' | 'description'>): string {
  const type = roleName(line.type);
  return line.description ? `${type} (${line.description})` : type;
}

/**
 * The cost type select groups, the same as on the gig cost table: active roles in configured order
 * (+ OTHER_ROLE). `current` = the line's type: kept in the musician group even when the role is
 * now inactive, so an existing line still shows its name.
 */
export function costTypeGroups(
  t: TFunction,
  reference: ReferenceData | undefined,
  current?: CostType,
): [label: string, codes: readonly CostType[]][] {
  const offered = reference?.costTypes.musicianRoles ?? [];
  const musician =
    current && isConfiguredRole(current) && !offered.includes(current)
      ? withCurrentRoles(offered, [current], reference?.musicianRoles ?? [])
      : offered;
  return [
    [t('costs.groupMusician'), musician],
    [t('costs.groupInternal'), reference?.costTypes.internalRoles ?? []],
    [t('costs.groupExpense'), reference?.costTypes.expenseCategories ?? []],
  ];
}

/** Active first, then by name (as the API; kept here so a just-changed row stays in place). */
export function sortLineups(lineups: readonly LineupTemplate[]): LineupTemplate[] {
  return [...lineups].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

