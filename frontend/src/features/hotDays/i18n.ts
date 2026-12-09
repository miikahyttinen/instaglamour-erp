// Hot days (contract "Hot days count gigs, not offers", 2026-12-09): the 🔥 in the Keikat list
// and the badge next to the date on the new-gig form, the convert dialog (gigs) and the new-offer
// form (offers). Spread into fi.ts / en.ts. EN must have exactly the same keys as FI.

export const fi = {
  hotDays: {
    /** Tooltip and accessible name of the 🔥 in the Keikat list. */
    flame: 'Kuuma päivä: {{count}} keikkaa',
    badge: 'Kuuma päivä 🔥',
    /** Badge count on the new-gig form and the convert dialog. */
    events: '{{count}} keikkaa',
    /** Badge count on the new-offer form. */
    offers: '{{count}} tarjousta',
  },
};

export const en: typeof fi = {
  hotDays: {
    flame: 'Hot day: {{count}} gigs',
    badge: 'Hot day 🔥',
    events: '{{count}} gigs',
    offers: '{{count}} offers',
  },
};
