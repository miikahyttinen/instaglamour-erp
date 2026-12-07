// "Omat / For me" page texts (was My gigs; renamed in TASK-210). Included under the top-level key `myEvents` in src/i18n/{fi,en}.ts.
// Terms follow docs/glossary.md.

export const fi = {
  title: 'Omat keikat',
  empty: 'Ei tulevia keikkoja',
  producer: 'Tuottaja',
  columns: {
    date: 'Päivä',
    event: 'Keikka',
    venue: 'Paikka',
    roles: 'Roolit',
    staffing: 'Miehitys',
  },
  tasks: {
    title: 'Omat tehtävät',
    empty: 'Ei avoimia tehtäviä',
  },
  offers: {
    title: 'Tarjoukset',
    empty: 'Ei avoimia tarjouksia',
    contractMissing: 'Sopimus tekemättä',
    followUp: 'Follow-up?',
    followUpDone: 'Follow-up tehty',
    columns: {
      date: 'Päivä',
      event: 'Tapahtuma',
      client: 'Asiakas',
      venue: 'Paikka',
      status: 'Tila',
      tag: 'Toimenpide',
    },
  },
};

export const en: typeof fi = {
  title: 'My gigs',
  empty: 'No upcoming gigs',
  producer: 'Producer',
  columns: {
    date: 'Date',
    event: 'Gig',
    venue: 'Venue',
    roles: 'Roles',
    staffing: 'Staffing',
  },
  tasks: {
    title: 'My tasks',
    empty: 'No open tasks',
  },
  offers: {
    title: 'Offers',
    empty: 'No open offers',
    contractMissing: 'Contract not done',
    followUp: 'Follow-up?',
    followUpDone: 'Follow-up done',
    columns: {
      date: 'Date',
      event: 'Event',
      client: 'Client',
      venue: 'Venue',
      status: 'Status',
      tag: 'To do',
    },
  },
};
