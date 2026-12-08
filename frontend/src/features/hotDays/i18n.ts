// Hot days (contract "Hot days", owner request 2026-12-08): the 🔥 in the Keikat list and the
// badge next to the date on the new-offer / new-gig forms and the convert dialog. Spread into
// fi.ts / en.ts. EN must have exactly the same keys as FI.

export const fi = {
  hotDays: {
    /** Tooltip and accessible name of the 🔥 in the Keikat list. */
    flame: 'Kuuma päivä: {{count}} tarjousta',
    badge: 'Kuuma päivä 🔥',
    offers: '{{count}} tarjousta',
  },
};

export const en: typeof fi = {
  hotDays: {
    flame: 'Hot day: {{count}} offers',
    badge: 'Hot day 🔥',
    offers: '{{count}} offers',
  },
};
