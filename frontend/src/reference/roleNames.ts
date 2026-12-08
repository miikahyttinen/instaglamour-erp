import type { TFunction } from 'i18next';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isFixedCostType,
  LEGACY_COST_TYPES,
  type CostType,
  type Language,
  type RoleKey,
} from '../api/enums';
import type { MusicianRole } from '../api/types';
import { useLang } from '../i18n/useLang';
import { useReference } from './useReference';

// Role names (api-contract "Role configuration"). Musician roles are data: their names come from
// `reference.musicianRoles` (public pages: `typeNameFi/En` on the line). Fixed cost types
// (OTHER_ROLE, internal roles, expense categories) keep their i18n labels. Every place that shows a
// cost type / role name goes through this module.

/** FI/EN names of a role: EN falls back to FI. */
export interface RoleNames {
  nameFi: string;
  nameEn: string | null;
}

/** The role's name in `lang` (EN falls back to FI). */
export function roleNameOf(names: RoleNames, lang: Language): string {
  return lang === 'en' ? names.nameEn?.trim() || names.nameFi : names.nameFi;
}

/** Name of a configured role key from the role list; unknown key → the key itself. */
export function roleName(roles: readonly MusicianRole[] | undefined, key: RoleKey, lang: Language): string {
  const role = roles?.find((r) => r.key === key);
  return role ? roleNameOf(role, lang) : key;
}

const isLegacyCostType = (code: string) => (LEGACY_COST_TYPES as readonly string[]).includes(code);

/**
 * Label of any cost type: fixed types from i18n, configured roles by name, removed role codes in
 * old history (`legacyCostType`) from i18n; anything else → the key.
 */
export function costTypeName(
  t: TFunction,
  roles: readonly MusicianRole[] | undefined,
  code: CostType,
  lang: Language,
): string {
  if (isFixedCostType(code)) return t(`costType.${code}`);
  const role = roles?.find((r) => r.key === code);
  if (role) return roleNameOf(role, lang);
  if (isLegacyCostType(code)) return t(`legacyCostType.${code}`);
  return code;
}

/** Turns a cost type / role key into its label (see `useRoleName`). */
export type RoleNamer = (key: CostType, lang?: Language) => string;

/**
 * The role-name helper for components: `roleName(key, lang?)` → the label of a cost type or role
 * key in the UI language (or `lang`), from `reference.musicianRoles`. Before the reference has
 * loaded, configured roles show their key.
 */
export function useRoleName(): RoleNamer {
  const { t } = useTranslation();
  const uiLang = useLang();
  const { data } = useReference();
  const roles = data?.musicianRoles;
  return useCallback((key, lang) => costTypeName(t, roles, key, lang ?? uiLang), [t, roles, uiLang]);
}

/** Every configured role (incl. inactive), in configured order. */
export function useMusicianRoles(): readonly MusicianRole[] {
  const { data } = useReference();
  return data?.musicianRoles ?? NO_ROLES;
}

const NO_ROLES: readonly MusicianRole[] = [];
const NO_KEYS: readonly RoleKey[] = [];

/**
 * Roles a person can newly get (`reference.costTypes.personRoles`: active roles in order, no
 * OTHER_ROLE). Empty while the reference data is loading.
 */
export function usePersonRoles(): readonly RoleKey[] {
  const { data } = useReference();
  return data?.costTypes.personRoles ?? NO_KEYS;
}

/**
 * Choices for a field that already holds values: the offered (active) keys plus the field's current
 * values (e.g. a role that is now inactive, so existing data still shows its name), in configured
 * order; keys missing from `roles` last.
 */
export function withCurrentRoles(
  offered: readonly RoleKey[],
  current: readonly RoleKey[],
  roles: readonly MusicianRole[],
): RoleKey[] {
  const wanted = new Set([...offered, ...current]);
  const known = roles.filter((r) => wanted.has(r.key)).map((r) => r.key);
  return [...known, ...[...wanted].filter((key) => !known.includes(key))];
}

/** Public pages (no reference): the line's `typeNameFi/En` for configured roles, i18n for fixed types. */
export function publicTypeName(
  t: TFunction,
  line: { type: CostType; typeNameFi?: string | null; typeNameEn?: string | null },
  lang: Language,
): string {
  if (line.typeNameFi) return roleNameOf({ nameFi: line.typeNameFi, nameEn: line.typeNameEn ?? null }, lang);
  return costTypeName(t, undefined, line.type, lang);
}
