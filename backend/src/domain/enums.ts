/**
 * Fixed lists from docs/domain-model.md ("Fixed lists"). Shared by all backend modules;
 * the database enums in prisma/schema.prisma must contain exactly the same values.
 * Musician roles are not here: they are data (table `musician_role`, TASK-066).
 */
import type {
  EventType,
  InvoiceRowStatus,
  Logistics,
  OfferDisposition,
  OfferSource,
  PartnerColor,
  PartnerRole,
  TechnicalSetup,
} from '../generated/prisma/enums.js';

/**
 * Kind of sign-in user (api-contract "Accountant role", 2026-12-06). Only `PARTNER` is a partner in
 * business logic (seller, producer, task owner, hours, …); `ACCOUNTANT` may use only the allowlisted
 * endpoints (src/auth/accountantAccess.ts).
 */
export const PARTNER_ROLES = ['PARTNER', 'ACCOUNTANT'] as const satisfies readonly PartnerRole[];
export type PartnerRoleCode = (typeof PARTNER_ROLES)[number];

/**
 * Partner badge colours (api-contract "Partner colour badges", 2026-12-07; TASK-065). Per-partner
 * data set in the app or the seed, never mapped from names in code (BR-090).
 */
export const PARTNER_COLORS = [
  'RED',
  'ORANGE',
  'YELLOW',
  'GREEN',
  'BLUE',
  'PURPLE',
  'PINK',
  'TEAL',
] as const satisfies readonly PartnerColor[];
export type PartnerColorCode = (typeof PARTNER_COLORS)[number];

/**
 * Cost types (api-contract "Role configuration", 2026-12-07; TASK-066). A cost line / lineup line /
 * purchase order line `type` is a string: either one of the FIXED types below or the key of a
 * configured musician role (table `musician_role`, src/musicianRoles/store.ts). Person roles are
 * musician role keys only. Musician roles are data: there is no code list of them.
 */
export type CostType = string;

/** The custom musician role with a free-text description: a cost line type only, never a person role. */
export const OTHER_ROLE = 'OTHER_ROLE';

export const INTERNAL_ROLES = ['OFFICE', 'SALES', 'PRODUCTION'] as const;

export const EXPENSE_CATEGORIES = [
  'FUEL',
  'VEHICLE',
  'TRAVEL',
  'PARKING',
  'ACCOMMODATION',
  'FOOD',
  'EQUIPMENT_RENTAL',
  'ARRANGEMENT',
  'LEAD_FEE',
  'OTHER',
] as const;

/** Types that are not musician roles: internal roles and expense categories (fixed, not configurable). */
export const NON_MUSICIAN_TYPES = [...INTERNAL_ROLES, ...EXPENSE_CATEGORIES] as const;

/** Every fixed (not configurable) cost type: OTHER_ROLE, internal roles and expense categories. */
export const FIXED_COST_TYPES = [OTHER_ROLE, ...NON_MUSICIAN_TYPES] as const;
export type FixedCostType = (typeof FIXED_COST_TYPES)[number];

const fixedCostTypeSet: ReadonlySet<string> = new Set(FIXED_COST_TYPES);
const nonMusicianTypeSet: ReadonlySet<string> = new Set(NON_MUSICIAN_TYPES);

export function isFixedCostType(type: unknown): type is FixedCostType {
  return typeof type === 'string' && fixedCostTypeSet.has(type);
}

/** Format of a musician role key and of every stored cost type (CHECK constraints in the database). */
export const ROLE_KEY_PATTERN = /^[A-Z0-9_]{1,40}$/;
export const ROLE_KEY_MAX = 40;

/**
 * A musician role (BR-023, BR-026: load-in switch, staffing, double booking, gig count, My gigs): a
 * configured role or OTHER_ROLE. Every stored type is a fixed type or a configured role key (checked
 * on every new use), so "musician role" = any type that is not an internal role or an expense
 * category. No role has special logic.
 */
export function isMusicianRole(type: string): boolean {
  return !nonMusicianTypeSet.has(type);
}

/** Single choice (domain-model.md "TechnicalSetup"); an event may also have none (null). */
export const TECHNICAL_SETUPS = ['HOUSE_TECH', 'SET_A', 'SET_B', 'SET_C'] as const satisfies readonly TechnicalSetup[];

/** Status of one invoice row, set by hand (api-contract "Invoicing v3"); payments are not tracked. */
export const INVOICE_ROW_STATUSES = ['NOT_SENT', 'SENT'] as const satisfies readonly InvoiceRowStatus[];
export type InvoiceRowStatusCode = (typeof INVOICE_ROW_STATUSES)[number];

/** Derived invoicing state of an event (api-contract "Invoicing v3"); not stored. */
export const INVOICE_STATES = ['OPEN_INVOICES', 'FULLY_INVOICED', 'PARTLY_INVOICED', 'NONE'] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];

/** Single choice (domain-model.md "Logistics"); an event may also have none (null). */
export const LOGISTICS = ['OWN_VAN', 'RENTAL_VAN', 'TAXI', 'OTHER'] as const satisfies readonly Logistics[];

/**
 * Removed musician roles: HORN_1, HORN_2, TECHNICIAN (2026-10-30, TASK-041) and PIANO (2026-11-07,
 * TASK-052). The API rejects them (400 INVALID_VALUE); seed and import files may still contain them
 * and are converted like the migrations 20261030120000_remove_legacy_roles and
 * 20261107120000_piano_keys_person_roles did with the stored data. They are reserved: a new
 * configured role never gets one of these keys (old history entries and files still use them).
 */
export const LEGACY_ROLES = ['HORN_1', 'HORN_2', 'TECHNICIAN', 'PIANO'] as const;
export type LegacyRole = (typeof LEGACY_ROLES)[number];

const legacyRoleSet: ReadonlySet<string> = new Set(LEGACY_ROLES);

export function isLegacyRole(code: unknown): code is LegacyRole {
  return typeof code === 'string' && legacyRoleSet.has(code);
}

/**
 * The current code for a removed role: HORN_1 → TRUMPET, TECHNICIAN → MIX, PIANO → KEYS, HORN_2 → SAX
 * when the person's roles contain SAX but not TROMBONE, otherwise TROMBONE (also when there is no person).
 */
export function convertLegacyRole(code: LegacyRole, personRoles: readonly unknown[] = []): string {
  switch (code) {
    case 'PIANO':
      return 'KEYS';
    case 'HORN_1':
      return 'TRUMPET';
    case 'TECHNICIAN':
      return 'MIX';
    case 'HORN_2':
      return personRoles.includes('SAX') && !personRoles.includes('TROMBONE') ? 'SAX' : 'TROMBONE';
  }
}

/**
 * Keys a new configured role can never get (TASK-066): every fixed cost type and the removed legacy
 * role codes. Key generation appends `_2`, `_3`… on a collision with these or an existing role.
 */
export const RESERVED_ROLE_KEYS: ReadonlySet<string> = new Set<string>([...FIXED_COST_TYPES, ...LEGACY_ROLES]);

/** Cost types whose line needs a free-text description. */
export const DESCRIPTION_REQUIRED_TYPES: ReadonlySet<CostType> = new Set<CostType>(['OTHER', OTHER_ROLE]);

/** Lines whose person must be an active partner (or none) when created / when the person changes. */
export const PARTNER_ONLY_TYPES: ReadonlySet<CostType> = new Set<CostType>(['SALES', 'PRODUCTION']);

/** FUEL lines are estimates only and can never be paid (BR-008). */
export function isPayable(type: CostType): boolean {
  return type !== 'FUEL';
}

/** Seeded setting keys (docs/domain-model.md "Setting"). */
export const SETTING_KEYS = {
  loadInDeduction: 'fees.load_in_deduction',
} as const;

export const ALL_SETTING_KEYS = Object.values(SETTING_KEYS);

/**
 * Former default fee settings, removed 2026-11-06 (lineups define all fees; migration
 * 20261106120000_lineup_lines moved their values into each lineup's OFFICE/SALES/PRODUCTION lines).
 * Seed/import files may still contain them: they are used only to convert legacy lineup `roles`
 * and are never stored.
 */
export const LEGACY_FEE_SETTING_KEYS = {
  officeDefault: 'fees.office_default',
  salesDefault: 'fees.sales_default',
  productionDefault: 'fees.production_default',
} as const;

export const ALL_LEGACY_FEE_SETTING_KEYS = Object.values(LEGACY_FEE_SETTING_KEYS);

/**
 * Optional numeric settings (integers ≥ 0): the code has a default when the row is missing.
 * `fees.performer_vat_rate_bp` = the former single VAT rate in basis points (TASK-050; 1350 = 13.5 %),
 * still accepted: used as the first rate when `fees.performer_vat_rates_bp` is missing.
 */
export const OPTIONAL_NUMBER_SETTING_KEYS = {
  performerVatRateBp: 'fees.performer_vat_rate_bp',
} as const;

export const ALL_OPTIONAL_NUMBER_SETTING_KEYS = Object.values(OPTIONAL_NUMBER_SETTING_KEYS);

/**
 * Former single VAT rate (TASK-050). Replaced by `fees.performer_vat_rates_bp`; if only this row
 * exists, its value is used as the first rate.
 */
export const DEFAULT_PERFORMER_VAT_RATE_BP = 1350;

/**
 * `fees.performer_vat_rates_bp` = the VAT rates a freelancer can choose on a PO, comma-separated
 * basis points stored as text (api-contract "Freelancer PO: VAT rate choice", 2026-11-04).
 * "No VAT" (0) is always allowed in addition to these.
 */
export const PERFORMER_VAT_RATES_SETTING_KEY = 'fees.performer_vat_rates_bp';

/** Default of `fees.performer_vat_rates_bp` when neither VAT setting row exists. */
export const DEFAULT_PERFORMER_VAT_RATES_BP: readonly number[] = [1350, 2550];

/** Highest accepted rate (100 %) in basis points. */
export const MAX_PERFORMER_VAT_RATE_BP = 10000;

/**
 * Parse a `fees.performer_vat_rates_bp` value: comma-separated whole numbers 1…10000, unique, at least
 * one. Returns null when the text is not valid.
 */
export function parsePerformerVatRates(text: string): number[] | null {
  const parts = text.split(',').map((p) => p.trim());
  if (parts.length === 0 || parts.some((p) => !/^\d{1,5}$/.test(p))) return null;
  const rates = parts.map(Number);
  if (rates.some((r) => r < 1 || r > MAX_PERFORMER_VAT_RATE_BP)) return null;
  if (new Set(rates).size !== rates.length) return null;
  return rates;
}

/** Text settings for offers (domain-model.md "Settings (additions)"); optional in the seed. */
export const OFFER_SETTING_KEYS = {
  defaultIncludes: 'offers.default_includes',
} as const;

export const ALL_OFFER_SETTING_KEYS = Object.values(OFFER_SETTING_KEYS);

/**
 * Former offer settings: the reference texts (replaced by the Reference table, TASK-018, BR-108) and
 * the default Spotify link (replaced by the fixed SPOTIFY_URL in offers/constants.ts, TASK-022).
 * Older seed files may still contain them: they are accepted and ignored. Existing rows are left in
 * the database unused.
 */
export const LEGACY_OFFER_SETTING_KEYS = ['offers.references_fi', 'offers.references_en', 'offers.default_spotify_url'] as const;

/** Offer fixed lists (domain-model.md "Offer"). */
export const OFFER_SOURCES = ['EMAIL', 'WEBSITE', 'INSTAGRAM', 'OTHER'] as const satisfies readonly OfferSource[];
export const EVENT_TYPES = ['PRIVATE', 'WEDDING', 'CORPORATE'] as const satisfies readonly EventType[];
export const OFFER_DISPOSITIONS = [
  'PENDING',
  'WON',
  'CANCELLED',
  'NO_RESPONSE',
  'LOST_PRICE',
  'LOST_COMPETITOR',
  'LOST_OTHER',
  'NO_CAPACITY',
] as const satisfies readonly OfferDisposition[];

export const LANGUAGES = ['fi', 'en'] as const;
