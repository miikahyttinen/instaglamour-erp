import type { PartnerColor } from '../api/enums';
import type { Id, Partner } from '../api/types';
import { PARTNER_NAME_COLORS } from './partnerColors';

/**
 * Classes of a partner badge: `partner-badge partner-badge-blue` …; null / missing colour → only
 * `partner-badge` (neutral grey). Pass the effective colour (`partnerColorOf`).
 */
export function partnerBadgeClass(color: PartnerColor | null | undefined): string {
  return color ? `partner-badge partner-badge-${color.toLowerCase()}` : 'partner-badge';
}

/**
 * Class of an inline partner select drawn as the chosen partner's badge (`.partner-select`): the
 * colour modifier sets the badge variables for the control. Options stay plain.
 */
export function partnerSelectClass(color: PartnerColor | null | undefined, className?: string): string {
  return ['partner-select', color && `partner-badge-${color.toLowerCase()}`, className].filter(Boolean).join(' ');
}

/** First word of a name (trimmed); '' for an empty name. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/**
 * Text of a compact partner badge / partner select (api-contract "Compact partner badges and
 * selects"): the first name. When another partner in `partners` (the whole reference list:
 * active, removed, accountants) has the same first name (case-insensitive), the full name instead,
 * so two partners never read the same. Empty name → ''.
 */
export function partnerShortName(name: string, partners?: readonly Pick<Partner, 'name'>[]): string {
  const full = name.trim();
  const first = firstName(full);
  if (!first) return full;
  const key = first.toLocaleLowerCase();
  const clash = partners?.some((p) => p.name.trim() !== full && firstName(p.name).toLocaleLowerCase() === key);
  return clash ? full : first;
}

/** The colour fixed in code for this name (first word, case-insensitive), or null. */
export function fixedPartnerColor(
  name: string,
  map: Readonly<Record<string, PartnerColor>> = PARTNER_NAME_COLORS,
): PartnerColor | null {
  const first = name.trim().split(/\s+/)[0]?.toLocaleLowerCase() ?? '';
  return first && Object.hasOwn(map, first) ? map[first]! : null;
}

/**
 * Effective badge colour (api-contract "Partner colour badges"): the colour fixed in code for the
 * partner's first name, else the stored `color`, else null (neutral grey).
 */
export function partnerColorOf(
  partner: { name: string; color?: PartnerColor | null } | undefined,
  map: Readonly<Record<string, PartnerColor>> = PARTNER_NAME_COLORS,
): PartnerColor | null {
  if (!partner) return null;
  return fixedPartnerColor(partner.name, map) ?? partner.color ?? null;
}

/** A partner of the reference list by id (incl. removed partners and accountants). */
export function partnerById(partners: readonly Partner[] | undefined, id: Id | null | undefined): Partner | undefined {
  return id ? partners?.find((p) => p.id === id) : undefined;
}
