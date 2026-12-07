import type { PartnerColor } from '../api/enums';
import type { Id, Partner } from '../api/types';

/**
 * Classes of a partner badge: `partner-badge partner-badge-blue` …; null / missing colour → only
 * `partner-badge` (neutral grey). The colour is per-partner data (api-contract "Partner colour
 * badges"); it is never derived from a name (BR-090).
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

/** A partner of the reference list by id (incl. removed partners and accountants). */
export function partnerById(partners: readonly Partner[] | undefined, id: Id | null | undefined): Partner | undefined {
  return id ? partners?.find((p) => p.id === id) : undefined;
}
