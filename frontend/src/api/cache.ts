import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback } from 'react';

/**
 * Root query keys shared across features. Each feature builds its own keys under its root,
 * so invalidating a root refreshes every query of that kind.
 */
export const rootKeys = {
  /** My gigs page: ['my-events'] (GET /api/me/events). Not under ['me'], so the `me` query's
   *  cancel / invalidate never touches it. */
  myEvents: ['my-events'],
  /** My gigs page, offers section: ['my-offers'] (GET /api/me/offers). Refetched after event and
   *  offer changes (contract done, follow-up done, convert, disposition…). */
  myOffers: ['my-offers'],
  /** Event lists: ['events', 'list', query]. */
  eventLists: ['events', 'list'],
  /** Laskutus page: ['invoice-rows'] (GET /api/invoice-rows). Refetched after every invoice row
   *  and gig change (client, date, lineup name, Laskutustiedot, delete / restore…). */
  invoiceRows: ['invoice-rows'],
  /** Cost lines on the person page (all years): ['people', 'cost-lines', id]. */
  personCostLines: ['people', 'cost-lines'],
  /** Client list and client pages: ['clients', …] (event counts and linked events, UC-027). */
  clients: ['clients'],
  /** Offer lists, offer pages and offer history: ['offers', …] (UC-028). */
  offers: ['offers'],
  /** Hot days by gigs (≥ 3 sold gigs on a date): ['hot-days', 'events', from, to] (Keikat list:
   *  the selected year; new-gig form and convert dialog: one date). Refetched after every event
   *  change (affectedLists.events), which includes offer convert. */
  hotEventDays: ['hot-days', 'events'],
  /** Hot days by offers (≥ 3 offers on a date): ['hot-days', 'offers', date, date] (new-offer
   *  form only). Refetched after every offer change (refreshAfterOfferChange). */
  hotOfferDays: ['hot-days', 'offers'],
  /** Manual hot-day marks: ['hot-days', 'marks', from, to] (Keikat list menu: the selected year). */
  hotDayMarks: ['hot-days', 'marks'],
  /** Everything hot-day (both kinds and the marks): refetched after a mark is set or removed. */
  hotDays: ['hot-days'],
  /** Purchase order lists, pages, history and the log: ['purchase-orders', …] (UC-034). */
  purchaseOrders: ['purchase-orders'],
  /** Hour entries and totals: ['hours', …]. */
  hours: ['hours'],
  /** Budget: ['budget', year]. */
  budget: ['budget'],
  /** Lineup list on the settings page (gig counts): ['lineup-templates']. */
  lineups: ['lineup-templates'],
  /** Roles tab on the settings page (with usage counts): ['musician-roles']. Role names elsewhere
   *  come from the reference data (['reference']), refetched after every role change. */
  musicianRoles: ['musician-roles'],
  /** Parameters tab on the settings page: ['settings', 'parameters']. */
  parameters: ['settings', 'parameters'],
} as const satisfies Record<string, QueryKey>;

/** What a mutation changed; decides which lists are refetched. */
export type YearDataChange = 'events' | 'hours' | 'budget';

const affectedLists: Record<YearDataChange, readonly QueryKey[]> = {
  // Event and cost line changes: event lists, My gigs (gigs and offers: contract done), person cost lines, clients (their event
  // lists) and offers (a deleted converted event still links from its offer) and lineups (gig counts),
  // and the Laskutus page (invoice rows and their gig's data).
  events: [
    rootKeys.eventLists,
    rootKeys.invoiceRows,
    rootKeys.myEvents,
    rootKeys.myOffers,
    rootKeys.personCostLines,
    rootKeys.clients,
    rootKeys.offers,
    rootKeys.lineups,
    // Role usage counts (cost lines per role).
    rootKeys.musicianRoles,
    // Hot days by gigs (create, move, cancel, uncancel, delete, restore, convert).
    rootKeys.hotEventDays,
  ],
  hours: [rootKeys.hours],
  budget: [rootKeys.budget],
};

/** Refetches the lists affected by `change`. */
export function invalidateYearData(queryClient: QueryClient, change: YearDataChange): Promise<void> {
  return Promise.all(
    affectedLists[change].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ).then(() => undefined);
}

/** Hook form of `invalidateYearData`: use after every event, cost line, hours or budget mutation. */
export function useInvalidateYearData() {
  const queryClient = useQueryClient();
  return useCallback((change: YearDataChange) => invalidateYearData(queryClient, change), [queryClient]);
}
