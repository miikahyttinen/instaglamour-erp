// Fixed code lists from docs/domain-model.md and docs/api-contract.md.
// Each list is the single source for its union type, and the i18n test checks that every
// code has an FI and EN label.

export const LANGUAGES = ['fi', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Kind of sign-in user (api-contract "Accountant role"): PARTNER (default) | ACCOUNTANT. */
export const PARTNER_ROLES = ['PARTNER', 'ACCOUNTANT'] as const;
export type PartnerRole = (typeof PARTNER_ROLES)[number];

/** Badge colour of a partner (api-contract "Partner colour badges"); null on the partner = none. */
export const PARTNER_COLORS = ['RED', 'ORANGE', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'PINK', 'TEAL'] as const;
export type PartnerColor = (typeof PARTNER_COLORS)[number];

/**
 * Musician (person) roles are data, not a code list (api-contract "Role configuration"): partners
 * add, rename, reorder and hide them in Asetukset → Roolit. The API keeps them as uppercase string
 * keys wherever a cost type / role appears; names come from `reference.musicianRoles`
 * (`src/reference/roleNames.ts`). Any cost type that is not one of the fixed types below is a
 * configured role key.
 */
export type RoleKey = string;

/** Custom role with a description: a fixed musician cost type, never a person role. */
export const CUSTOM_ROLE = 'OTHER_ROLE';

/**
 * Roles removed on 2026-10-30 (api-contract "Role cleanup"; converted to TRUMPET / SAX|TROMBONE /
 * MIX) and PIANO, merged into KEYS on 2026-11-07. Stored history entries keep these codes, so
 * history still labels them (`legacyCostType`).
 */
export const LEGACY_COST_TYPES = ['HORN_1', 'HORN_2', 'TECHNICIAN', 'PIANO'] as const;
export type LegacyCostType = (typeof LEGACY_COST_TYPES)[number];

export const INTERNAL_ROLES = ['OFFICE', 'SALES', 'PRODUCTION'] as const;
export type InternalRole = (typeof INTERNAL_ROLES)[number];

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
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Fixed cost types (not configurable; labels in the i18n files under `costType`). */
export const FIXED_COST_TYPES = [CUSTOM_ROLE, ...INTERNAL_ROLES, ...EXPENSE_CATEGORIES] as const;
export type FixedCostType = (typeof FIXED_COST_TYPES)[number];

/** A cost line type: a fixed type or a configured musician role key. */
// `string & {}` keeps editor completion for the fixed types while any role key is accepted.
export type CostType = FixedCostType | (RoleKey & {});

/** One choice per event: house tech or one of the own PA sets A–C. */
export const TECHNICAL_SETUPS = ['HOUSE_TECH', 'SET_A', 'SET_B', 'SET_C'] as const;
export type TechnicalSetup = (typeof TECHNICAL_SETUPS)[number];

export const LOGISTICS = ['OWN_VAN', 'RENTAL_VAN', 'TAXI', 'OTHER'] as const;
export type Logistics = (typeof LOGISTICS)[number];

export const EVENT_STATUSES = ['SOLD', 'CANCELLED'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** Display status: a SOLD event with a past date is shown as "played" (BR-010). */
export const EVENT_DISPLAY_STATUSES = ['SOLD', 'PLAYED', 'CANCELLED'] as const;
export type EventDisplayStatus = (typeof EVENT_DISPLAY_STATUSES)[number];

/**
 * Former gig-level invoicing status (removed by api-contract "Invoice rows"). Only old history
 * entries (UPDATED field `invoiceStatus`) still hold these codes.
 */
export const LEGACY_INVOICE_STATUSES = ['NONE', 'READY', 'PREPAYMENT_PAID', 'INVOICED', 'PAID'] as const;
export type LegacyInvoiceStatus = (typeof LEGACY_INVOICE_STATUSES)[number];

/** Status of one invoice row, in workflow order (api-contract "Invoicing v3"). */
export const INVOICE_ROW_STATUSES = ['NOT_SENT', 'SENT'] as const;
export type InvoiceRowStatus = (typeof INVOICE_ROW_STATUSES)[number];

/**
 * Former invoice row statuses (before "Invoicing v3"). Only old history entries still hold these
 * codes (READY → NOT_SENT, PAID → SENT in the migration).
 */
export const LEGACY_INVOICE_ROW_STATUSES = ['READY', 'PAID'] as const;

/**
 * A gig's invoicing state, derived from its total and rows (api-contract "Invoicing v3"); listed in
 * filter / sort order (nothing to do first, then open invoices, partly, fully invoiced last).
 */
export const INVOICE_STATES = ['NONE', 'OPEN_INVOICES', 'PARTLY_INVOICED', 'FULLY_INVOICED'] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];

export const TASK_STATUSES = ['OPEN', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const EVENT_HISTORY_TYPES = [
  'CREATED',
  'UPDATED',
  'MOVED',
  'CANCELLED',
  'UNCANCELLED',
  'DELETED',
  'RESTORED',
  'READY_FOR_INVOICE',
  'READY_FOR_INVOICE_CLEARED',
  'INVOICE_ROW_ADDED',
  'INVOICE_ROW_UPDATED',
  'INVOICE_ROW_REMOVED',
  'COST_ADDED',
  'COST_UPDATED',
  'COST_REMOVED',
  'COST_PAID',
  'COST_UNPAID',
  'ATTACHMENT_ADDED',
  'ATTACHMENT_REMOVED',
] as const;
export type EventHistoryType = (typeof EVENT_HISTORY_TYPES)[number];

export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'INVALID_STATUS_TRANSITION',
  'EVENT_DELETED',
  'COST_NOT_PAYABLE',
  'BUDGET_NOT_EMPTY',
  'CLIENT_IN_USE',
  'LINEUP_IN_USE',
  'ALREADY_CONVERTED',
  'OFFER_NOT_CONVERTIBLE',
  'CANNOT_REMOVE_SELF',
  'LAST_PARTNER',
  'COST_LINE_ON_PURCHASE_ORDER',
  'COST_LINE_NOT_ELIGIBLE',
  'PERSON_IS_PARTNER',
  'ROLE_IN_USE',
  'FILE_TOO_LARGE',
  'UNSUPPORTED_FILE_TYPE',
  'RATE_LIMITED',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const FIELD_CODES = [
  'REQUIRED',
  'INVALID_DATE',
  'END_BEFORE_START',
  'NEGATIVE_AMOUNT',
  'INVALID_VALUE',
  'DESCRIPTION_REQUIRED',
  'INVALID_HOURS',
  'DUPLICATE',
  'TOO_LONG',
  'UNKNOWN_REFERENCE',
  'NOT_EDITABLE',
  'NOT_PARTNER',
] as const;
export type FieldCode = (typeof FIELD_CODES)[number];

export const WARNING_CODES = ['PERSON_DOUBLE_BOOKED', 'DUPLICATE_NAME'] as const;
export type WarningCode = (typeof WARNING_CODES)[number];

/** Offer status, derived on the server from the disposition (BR-102). */
export const OFFER_STATUSES = ['OPEN', 'ACCEPTED', 'REJECTED'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

/** `status` filter of `GET /api/offers`: OPEN includes expired; EXPIRED = open and past. */
export const OFFER_STATUS_FILTERS = ['OPEN', 'EXPIRED', 'ACCEPTED', 'REJECTED'] as const;
export type OfferStatusFilter = (typeof OFFER_STATUS_FILTERS)[number];

export const OFFER_DISPOSITIONS = [
  'PENDING',
  'WON',
  'CANCELLED',
  'NO_RESPONSE',
  'LOST_PRICE',
  'LOST_COMPETITOR',
  'LOST_OTHER',
  'NO_CAPACITY',
] as const;
export type OfferDisposition = (typeof OFFER_DISPOSITIONS)[number];

/** Where the offer request came from (domain model: Offer.source). */
export const OFFER_SOURCES = ['EMAIL', 'WEBSITE', 'INSTAGRAM', 'OTHER'] as const;
export type OfferSource = (typeof OFFER_SOURCES)[number];

/** Kind of event the offer is for (domain model: Offer.event_type). */
export const OFFER_EVENT_TYPES = ['PRIVATE', 'WEDDING', 'CORPORATE'] as const;
export type OfferEventType = (typeof OFFER_EVENT_TYPES)[number];

/** Offer history event types (domain model: OfferEvent, BR-103). */
export const OFFER_HISTORY_TYPES = [
  'CREATED',
  'UPDATED',
  'DISPOSITION_CHANGED',
  'CONVERTED',
  'LINK_REGENERATED',
  'DELETED',
  'RESTORED',
] as const;
export type OfferHistoryType = (typeof OFFER_HISTORY_TYPES)[number];

/** `?error=` codes on /login after the Google callback. */
export const SIGN_IN_ERROR_CODES = ['WRONG_DOMAIN', 'NOT_A_PARTNER', 'SIGN_IN_FAILED'] as const;
export type SignInErrorCode = (typeof SIGN_IN_ERROR_CODES)[number];

const NON_MUSICIAN_TYPES: readonly string[] = [...INTERNAL_ROLES, ...EXPENSE_CATEGORIES];

/**
 * Musician line: a configured role or OTHER_ROLE, i.e. anything but an internal role or an expense
 * category (every configured role behaves like today's musician roles; no role has special logic).
 */
export function isMusicianRole(type: CostType): boolean {
  return !NON_MUSICIAN_TYPES.includes(type);
}

/** A configured role key (a musician type other than OTHER_ROLE): what a person can have. */
export function isConfiguredRole(type: CostType): boolean {
  return type !== CUSTOM_ROLE && isMusicianRole(type);
}

export function isFixedCostType(type: string): type is FixedCostType {
  return (FIXED_COST_TYPES as readonly string[]).includes(type);
}

/** SALES / PRODUCTION lines may only have a person linked to an active partner (400 NOT_PARTNER). */
export function isPartnerOnlyType(type: CostType): boolean {
  return type === 'SALES' || type === 'PRODUCTION';
}

export function isSignInErrorCode(value: string | null): value is SignInErrorCode {
  return value !== null && (SIGN_IN_ERROR_CODES as readonly string[]).includes(value);
}

export {
  PURCHASE_ORDER_EVENT_TYPES,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderEventType,
  type PurchaseOrderStatus,
} from './purchaseOrderTypes';
