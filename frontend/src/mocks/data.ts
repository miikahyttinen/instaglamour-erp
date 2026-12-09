// Synthetic mock data only (BR-090): no real names, domains or business numbers.
import { EXPENSE_CATEGORIES, INTERNAL_ROLES, LOGISTICS, TECHNICAL_SETUPS } from '../api/enums';
import type { LineupTemplate, Partner, ReferenceData } from '../api/types';
import { seedBudget, type BudgetState } from './budgetStore';
import { seedFreelancer, type FreelancerState } from './freelancerStore';
import { seedEventState } from './eventSeed';
import { emptyEventState, type EventState } from './eventStore';
import { seedHours, type HoursState } from './hoursStore';
import { seedMusicianRoles } from './musicianRoleSeed';
import { resetHotDayMarkStore } from './hotDayMarkStore';
import { resetImportStore } from './importStore';
import { seedOffers } from './offerSeed';
import { resetParameterStore } from './parameterStore';
import type { OfferState } from './offerStore';
import { seedPartnerPurchaseOrders } from './purchaseOrderStore';
import { seedReferences, type ReferencesState } from './referencesStore';
import { seedTasks, type TasksState } from './tasksStore';

export interface MockDb {
  partners: Partner[];
  /** Partner id of the signed-in mock user, or null. */
  sessionPartnerId: string | null;
  /**
   * Reference data; `lineupTemplates` holds every lineup (the reference endpoint lists the active
   * ones); `musicianRoles` every configured role (the endpoint derives `costTypes.musicianRoles` /
   * `personRoles` from the active ones, musicianRoleStore.ts).
   */
  reference: Omit<ReferenceData, 'partners' | 'lineupTemplates' | 'costTypes'> & {
    lineupTemplates: MockLineup[];
    costTypes: Omit<ReferenceData['costTypes'], 'musicianRoles' | 'personRoles'>;
  };
  /** Events, cost lines, invoice rows, history and people. */
  events: EventState;
  /** Offers, their history and the `offers.*` settings (UC-028…UC-031). */
  offers: OfferState;
  /** References shown on offers (BR-108). */
  references: ReferencesState;
  tasks: TasksState;
  hours: HoursState;
  budget: BudgetState;
  /** Freelancer link tokens and purchase orders (UC-033, UC-034). */
  freelancer: FreelancerState;
}

/** A lineup in the mock store; `eventCount` is derived from the events. */
export type MockLineup = Omit<LineupTemplate, 'eventCount'>;

const SESSION_KEY = 'mock-session-partner-id';

function initialPartners(): Partner[] {
  const year = new Date().getFullYear();
  // Synthetic partners with distinct badge colours (api-contract "Partner colour badges");
  // the accountant has none (neutral grey).
  return [
    {
      id: '00000000-0000-4000-8000-00000000000a',
      personId: '00000000-0000-4000-8000-0000000000a1',
      name: 'Partner A',
      email: 'partner.a@example.com',
      language: 'fi',
      selectedYear: year,
      active: true,
      role: 'PARTNER',
      color: 'BLUE',
    },
    {
      id: '00000000-0000-4000-8000-00000000000b',
      personId: '00000000-0000-4000-8000-0000000000b1',
      name: 'Partner B',
      email: 'partner.b@example.com',
      language: 'en',
      selectedYear: year,
      active: true,
      role: 'PARTNER',
      color: 'GREEN',
    },
    {
      id: '00000000-0000-4000-8000-00000000000c',
      personId: '00000000-0000-4000-8000-0000000000c1',
      name: 'Partner C',
      email: 'partner.c@example.com',
      language: 'fi',
      selectedYear: year,
      active: true,
      role: 'PARTNER',
      color: 'PINK',
    },
    // Synthetic accountant (api-contract "Accountant role"): signs in like a partner but only sees
    // Laskutus and Ostotilaukset; every other endpoint answers 403 (accountantGuard.ts).
    {
      id: '00000000-0000-4000-8000-00000000000d',
      personId: '00000000-0000-4000-8000-0000000000d1',
      name: 'Accountant A',
      email: 'accountant@example.com',
      language: 'fi',
      selectedYear: year,
      active: true,
      role: 'ACCOUNTANT',
      color: null,
    },
  ];
}

function initialReference(): MockDb['reference'] {
  return {
    // Lines as after the lineup migration: roles, then OFFICE / SALES / PRODUCTION.
    lineupTemplates: [
      {
        id: '00000000-0000-4000-8000-000000000101',
        name: 'Template A',
        active: true,
        lines: [
          { type: 'VOC', description: null, defaultCents: 10000 },
          { type: 'GUITAR', description: null, defaultCents: 10000 },
          { type: 'BASS', description: null, defaultCents: 10000 },
          { type: 'DRUMS', description: null, defaultCents: 10000 },
          { type: 'OFFICE', description: null, defaultCents: 1000 },
          { type: 'SALES', description: null, defaultCents: 1000 },
          { type: 'PRODUCTION', description: null, defaultCents: 1000 },
        ],
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        name: 'Template B',
        active: true,
        lines: [
          { type: 'VOC', description: null, defaultCents: 10000 },
          { type: 'KEYS', description: null, defaultCents: 10000 },
          { type: 'OFFICE', description: null, defaultCents: 1000 },
          { type: 'SALES', description: null, defaultCents: 1000 },
          { type: 'PRODUCTION', description: null, defaultCents: 1000 },
        ],
      },
      {
        id: '00000000-0000-4000-8000-000000000103',
        name: 'Template C',
        active: false,
        lines: [{ type: 'DJ', description: null, defaultCents: 10000 }],
      },
    ],
    settings: {
      loadInDeductionCents: 1000,
    },
    musicianRoles: seedMusicianRoles(),
    costTypes: {
      internalRoles: [...INTERNAL_ROLES],
      expenseCategories: [...EXPENSE_CATEGORIES],
    },
    technicalSetups: [...TECHNICAL_SETUPS],
    logistics: [...LOGISTICS],
    budgetCategories: [
      // Active budget rows only, in creation order (UC-020). Removed rows leave this list; their
      // amounts stay in db.budget. No fuel or actuals-only rows.
      { id: '00000000-0000-4000-8000-000000000201', name: 'Category A' },
      { id: '00000000-0000-4000-8000-000000000202', name: 'Category B' },
      { id: '00000000-0000-4000-8000-000000000203', name: 'Category C' },
    ],
  };
}

function readStoredSession(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(SESSION_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Freelancer links + POs (UC-033) and the extra partner-page demo POs (UC-034): one PO store. */
function seedFreelancerAndPurchaseOrders(
  events: EventState,
  partners: Partner[],
  reference: MockDb['reference'],
): FreelancerState {
  const state = seedFreelancer(events, partners[0]?.id);
  seedPartnerPurchaseOrders(state, events, partners, reference);
  return state;
}

function initialEvents(partners: Partner[], reference: MockDb['reference']): EventState {
  const state = emptyEventState();
  seedEventState(state, partners, reference);
  return state;
}

const startPartners = initialPartners();
const startReference = initialReference();
const startEvents = initialEvents(startPartners, startReference);

export const db: MockDb = {
  partners: startPartners,
  sessionPartnerId: readStoredSession(),
  reference: startReference,
  events: startEvents,
  offers: seedOffers(startEvents, startPartners),
  references: seedReferences(),
  tasks: seedTasks(),
  hours: seedHours(startPartners),
  budget: seedBudget(startReference.budgetCategories),
  freelancer: seedFreelancerAndPurchaseOrders(startEvents, startPartners, startReference),
};

/** Sets the mock session; kept in sessionStorage so a browser reload stays signed in. */
export function setMockSession(partnerId: string | null): void {
  db.sessionPartnerId = partnerId;
  try {
    if (partnerId) globalThis.sessionStorage?.setItem(SESSION_KEY, partnerId);
    else globalThis.sessionStorage?.removeItem(SESSION_KEY);
  } catch {
    // storage unavailable: session lives in memory only
  }
}

/** Resets every mock store to its seed (used between tests). */
export function resetMockDb(): void {
  db.partners = initialPartners();
  db.reference = initialReference();
  db.events = initialEvents(db.partners, db.reference);
  db.offers = seedOffers(db.events, db.partners);
  db.references = seedReferences();
  db.tasks = seedTasks();
  db.hours = seedHours(db.partners);
  db.budget = seedBudget(db.reference.budgetCategories);
  db.freelancer = seedFreelancerAndPurchaseOrders(db.events, db.partners, db.reference);
  resetImportStore();
  resetParameterStore();
  resetHotDayMarkStore();
  setMockSession(null);
}
