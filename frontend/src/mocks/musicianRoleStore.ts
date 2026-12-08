// Mock of "Role configuration" (musician roles as data). The roles live in
// `db.reference.musicianRoles` (all incl. inactive, by sortOrder; seed in musicianRoleSeed.ts);
// `/api/reference.costTypes` derives the active keys from them.
import { CUSTOM_ROLE, FIXED_COST_TYPES, isFixedCostType, type RoleKey } from '../api/enums';
import type { MusicianRole, MusicianRoleUsage } from '../api/types';
import { db } from './data';

/** Contract limits. */
export const ROLE_NAME_MAX = 60;
export const ROLE_KEY_MAX = 40;

export const allRoles = (): MusicianRole[] => db.reference.musicianRoles;
export const findRole = (key: string): MusicianRole | undefined => allRoles().find((r) => r.key === key);
export const activeRoleKeys = (): RoleKey[] => allRoles().filter((r) => r.active).map((r) => r.key);
export const isActiveRole = (key: string): boolean => findRole(key)?.active === true;

/** `/api/reference.costTypes` role lists: active keys in order (+ OTHER_ROLE for cost lines). */
export function roleCostTypes(): { musicianRoles: RoleKey[]; personRoles: RoleKey[] } {
  const active = activeRoleKeys();
  return { musicianRoles: [...active, CUSTOM_ROLE], personRoles: active };
}

/**
 * A cost line / lineup line type valid for a **new** use: a fixed type or an active role.
 * `existing` = the value the record already holds (kept even when inactive).
 */
export function isTypeAllowed(type: unknown, existing?: string | null): boolean {
  if (typeof type !== 'string') return false;
  if (isFixedCostType(type)) return true;
  if (existing !== undefined && existing === type) return findRole(type) !== undefined;
  return isActiveRole(type);
}

/** Role key from the FI name: ä/å→A, ö→O, uppercase, non-alphanumerics → `_`, ≤ 40, unique. */
export function roleKeyFrom(nameFi: string): RoleKey {
  const base =
    nameFi
      .replace(/[äåÄÅ]/g, 'A')
      .replace(/[öÖ]/g, 'O')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, ROLE_KEY_MAX)
      .replace(/_+$/, '') || 'ROLE';
  const taken = (key: string) =>
    allRoles().some((r) => r.key === key) || (FIXED_COST_TYPES as readonly string[]).includes(key);
  if (!taken(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `_${n}`;
    const key = `${base.slice(0, ROLE_KEY_MAX - suffix.length)}${suffix}`;
    if (!taken(key)) return key;
  }
}

/** Usage counts: lines on all gigs (incl. deleted), lineups with the role, people holding it. */
export function roleUsage(key: RoleKey): MusicianRoleUsage {
  return {
    costLines: db.events.costLines.filter((l) => l.type === key).length,
    lineups: db.reference.lineupTemplates.filter((l) => l.lines.some((line) => line.type === key)).length,
    people: db.events.people.filter((p) => p.roles.includes(key)).length,
  };
}

/** Keys in configured order (e.g. a person's roles). */
export function inRoleOrder(keys: readonly RoleKey[]): RoleKey[] {
  return allRoles()
    .map((r) => r.key)
    .filter((k) => keys.includes(k));
}
