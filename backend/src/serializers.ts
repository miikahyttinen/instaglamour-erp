/** Database rows → contract JSON shapes (docs/api-contract.md "Shared objects"). */
import { currentYear } from './domain/dates.js';
import type { RoleCatalog } from './musicianRoles/store.js';
import type { Partner, PartnerColor, PartnerRole, Person } from './generated/prisma/client.js';

export interface PartnerDto {
  id: string;
  personId: string;
  name: string;
  email: string;
  language: 'fi' | 'en';
  selectedYear: number;
  active: boolean;
  /** TASK-064: PARTNER or ACCOUNTANT. */
  role: PartnerRole;
  /** TASK-065: badge colour, null = none. */
  color: PartnerColor | null;
}

export function toPartnerDto(partner: Partner & { person: Person }, now = new Date()): PartnerDto {
  return {
    id: partner.id,
    personId: partner.personId,
    name: partner.person.name,
    email: partner.email,
    language: partner.language,
    selectedYear: partner.selectedYear ?? currentYear(now),
    active: partner.active,
    role: partner.role,
    color: partner.color,
  };
}

type PersonPartner = { id: string; email: string; active: boolean; role: PartnerRole; color: PartnerColor | null };

export interface PersonDto {
  id: string;
  name: string;
  active: boolean;
  /** UC-032: null = never a partner. */
  partner: PersonPartner | null;
  /** TASK-027: roles the person can play (musician role keys), unique, in the roles' configured order (TASK-066). */
  roles: string[];
  /** TASK-027: played SOLD non-deleted events with a musician-role line for the person (all years). */
  eventCount: number;
}

/** Prisma `include` that loads what `toPersonDto` needs (plus `eventCount`, see src/people/store.ts). */
export const personInclude = { partner: { select: { id: true, email: true, active: true, role: true, color: true } } } as const;

export type PersonWithPartner = Person & { partner: PersonPartner | null };

export function toPersonDto(person: PersonWithPartner, eventCount: number, roles: RoleCatalog): PersonDto {
  const { partner } = person;
  return {
    id: person.id,
    name: person.name,
    active: person.active,
    partner: partner ? { id: partner.id, email: partner.email, active: partner.active, role: partner.role, color: partner.color } : null,
    roles: roles.sortKeys(person.roles),
    eventCount,
  };
}
