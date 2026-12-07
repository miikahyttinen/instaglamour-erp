import type { PartnerColor } from '../api/enums';

/**
 * Partner badge colours fixed in code (owner decision 2026-12-07, api-contract "Partner colour
 * badges" → "Hard-coded colours"): partner first name (first word of the person's name, lower
 * case) → colour. Wins over the stored `Partner.color`. This constant is the ONLY place real names
 * may appear in the repository (owner-approved exception to BR-090, see CLAUDE.md); nothing else
 * may be added here. Tests use synthetic names and an injected map instead.
 */
export const PARTNER_NAME_COLORS: Readonly<Record<string, PartnerColor>> = {
  artti: 'RED',
  axel: 'GREEN',
  miika: 'ORANGE',
  julius: 'YELLOW',
  ilkka: 'BLUE',
};
