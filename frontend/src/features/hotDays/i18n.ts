// Hot days (contracts "Hot days count gigs, not offers" and "Manual hot-day marks", 2026-12-09):
// the 🔥 in the Keikat list, its right-click / long-press menu, and the badge next to the date on
// the new-gig form, the convert dialog (gigs) and the new-offer form (offers, plus the special
// dates of TASK-221). Spread into fi.ts / en.ts. EN must have exactly the same keys as FI.

export const fi = {
  hotDays: {
    /** Tooltip and accessible name of the 🔥 in the Keikat list (automatic). */
    flame: 'Kuuma päivä: {{count}} keikkaa',
    /** … when a partner marked the date hot. */
    flameMarked: 'Kuuma päivä (merkitty)',
    badge: 'Kuuma päivä 🔥',
    /** Badge count on the new-gig form and the convert dialog. */
    events: '{{count}} keikkaa',
    /** Badge count on the new-offer form. */
    offers: '{{count}} tarjousta',
    /** Badge text (instead of the count) for a date marked hot by hand. */
    badgeMarked: 'Merkitty kuumaksi',
    /** New-offer form: special hot offer dates (TASK-221). The name is the badge's text; the emoji
     *  in front come from specialOfferDays.ts. */
    special: {
      MIDSUMMER_FRIDAY: 'Juhannusperjantai',
      MIDSUMMER_SATURDAY: 'Juhannuslauantai',
      INDEPENDENCE_EVE: 'Itsenäisyyspäivän aatto',
    },
    /** Offer count after a special date's name, when the date also has ≥ 3 offers. */
    specialOffers: '· {{count}} tarjousta',
    menu: {
      /** Accessible name and visible title of the row menu. */
      label: 'Päivä {{date}}',
      markHot: 'Merkitse kuumaksi 🔥',
      markNotHot: 'Merkitse ei-kuumaksi',
      reset: 'Palauta automaattiseksi',
      error: 'Kuuman päivän merkinnän tallennus epäonnistui.',
    },
  },
};

export const en: typeof fi = {
  hotDays: {
    flame: 'Hot day: {{count}} gigs',
    flameMarked: 'Hot day (marked)',
    badge: 'Hot day 🔥',
    events: '{{count}} gigs',
    offers: '{{count}} offers',
    badgeMarked: 'Marked hot',
    special: {
      MIDSUMMER_FRIDAY: 'Midsummer Friday',
      MIDSUMMER_SATURDAY: 'Midsummer Saturday',
      INDEPENDENCE_EVE: 'Independence Day Eve',
    },
    specialOffers: '· {{count}} offers',
    menu: {
      label: 'Date {{date}}',
      markHot: 'Mark hot 🔥',
      markNotHot: 'Mark not hot',
      reset: 'Reset to automatic',
      error: 'Could not save the hot-day mark.',
    },
  },
};
