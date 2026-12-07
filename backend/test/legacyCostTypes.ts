/**
 * The values of the former Postgres enum "CostType" in enum order, as the last migration before
 * TASK-066 (20261107130000_voc_keys_role) left them. Migration 20261207130000_musician_roles turned
 * the columns into text and dropped the enum; tests of the older migrations compare against this.
 */
export const COST_TYPES_BEFORE_TASK066 = [
  'VOC',
  'BACKING_VOC',
  'VOC_KEYS',
  'BASS',
  'GUITAR',
  'DRUMS',
  'KEYS',
  'MIX',
  'SAX',
  'TRUMPET',
  'TROMBONE',
  'VIOLIN',
  'DJ',
  'OTHER_ROLE',
  'OFFICE',
  'SALES',
  'PRODUCTION',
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

/** The 13 person roles of that time (= the musician_role rows the TASK-066 migration creates), in order. */
export const PERSON_ROLES_BEFORE_TASK066 = COST_TYPES_BEFORE_TASK066.slice(0, 13);
