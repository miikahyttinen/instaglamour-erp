import type { Id, Partner } from '../api/types';

// Partner pickers (UC-032, BR-111): `/api/reference.partners` lists every partner, including
// removed (inactive) ones, so old events, offers, tasks and hours still show their names. New
// choices (seller, producer, task owner, offer seller) offer only active partners.
// Accountants (role ACCOUNTANT, api-contract "Accountant role") are in the same list so their names
// resolve (PO paidBy, histories) but are never offered as partners.

export interface PartnerOption {
  value: Id;
  label: string;
}

const NO_PARTNERS: Partner[] = [];

/** Role PARTNER (a real partner), not an accountant. `role` missing (older backend) = PARTNER. */
export function isPartnerRole(partner: Pick<Partner, 'role'>): boolean {
  return partner.role !== 'ACCOUNTANT';
}

/** An accountant sign-in user (Laskutus and Ostotilaukset only). */
export function isAccountant(partner: Pick<Partner, 'role'> | null | undefined): boolean {
  return partner?.role === 'ACCOUNTANT';
}

/** Active PARTNER-role user. `active` missing (older backend) counts as active. */
export function isActivePartner(partner: Partner): boolean {
  return partner.active !== false && isPartnerRole(partner);
}

/** Partners that can be chosen for new records (active, role PARTNER), in reference order. */
export function activePartners(partners: readonly Partner[] | undefined): Partner[] {
  return (partners ?? NO_PARTNERS).filter(isActivePartner);
}

/** PARTNER-role users, active and removed (lists that also show old records, e.g. hours). */
export function partnerRoleUsers(partners: readonly Partner[] | undefined): Partner[] {
  return (partners ?? NO_PARTNERS).filter(isPartnerRole);
}

/**
 * Options for a partner select: active partners, plus the record's current partner when it is
 * inactive (shown by name, so the saved value still renders). An id that is not in the
 * reference data at all shows as `unknownLabel`.
 */
export function partnerOptions(
  partners: readonly Partner[] | undefined,
  currentId?: Id | null,
  unknownLabel = '–',
): PartnerOption[] {
  const all = partners ?? NO_PARTNERS;
  const options = activePartners(all).map((p) => ({ value: p.id, label: p.name }));
  if (!currentId || options.some((o) => o.value === currentId)) return options;
  const current = all.find((p) => p.id === currentId);
  return [{ value: currentId, label: current?.name ?? unknownLabel }, ...options];
}
