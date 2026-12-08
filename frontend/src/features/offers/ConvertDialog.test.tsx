import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import type { EventCreate, EventDraft } from '../../api/types';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { addMockClient, partnerA, partnerB, TEST_YEAR } from '../../test/eventFixtures';
import { addMockOffer as addAnyOffer } from '../../test/offerFixtures';
import { renderApp, signInMock } from '../../test/renderApp';

const partnerC = () => db.partners[2]!;
/** A convertible offer (BR-109): accepted, dated in TEST_YEAR (future). */
const addMockOffer = (overrides: Parameters<typeof addAnyOffer>[0]) =>
  addAnyOffer({ disposition: 'WON', ...overrides });
const dialog = () => screen.getByRole('dialog', { name: 'Muuta keikaksi' });
const priceBox = () => within(dialog()).getByRole('textbox', { name: 'Hinta (alv 0 %)' });
const optionNames = (name: string) =>
  within(within(dialog()).getByRole('combobox', { name })).getAllByRole('option').map((o) => o.textContent);

/** Offer page → open the convert modal and wait for the prefilled form. */
async function openConvert(offerId: string) {
  const app = renderApp(`/offers/${offerId}`);
  await app.user.click(await screen.findByRole('button', { name: /^Muuta keikaksi:/ }));
  await within(dialog()).findByRole('textbox', { name: 'Paikka' });
  return app;
}

/** Opens the modal and types a price (it starts empty, owner 2026-12-08). */
async function openConvertWithPrice(offerId: string, price = '1000') {
  const app = await openConvert(offerId);
  await app.user.type(priceBox(), price);
  return app;
}

describe('convert offer to event in a modal (UC-031, BR-105)', () => {
  let clientId: string;
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
    clientId = addMockClient('Client X').id;
  });

  it('prefills the key fields from the event draft and shows the yellow review tag', async () => {
    const offer = addMockOffer({
      clientId,
      eventName: 'Event 1',
      city: 'City Y',
      priceCents: 123456,
      sellerId: partnerB().id,
    });
    await openConvert(offer.id);
    const d = within(dialog());
    const review = d.getByRole('note');
    expect(review).toHaveTextContent('Tarkista, että tiedot ovat oikein.');
    expect(review.querySelector('.tag-warn')).not.toBeNull();
    expect(d.getByLabelText('Alkupäivä')).toHaveValue(offer.eventDate);
    // The lineup is not prefilled (BR-105, 2026-11-07): no choice, no custom name field.
    expect(d.getByRole('combobox', { name: 'Kokoonpano' })).toHaveValue('');
    expect(d.getByRole('combobox', { name: 'Kokoonpano' })).toHaveDisplayValue('Valitse kokoonpano');
    expect(d.queryByRole('textbox', { name: 'Kokoonpanon nimi' })).not.toBeInTheDocument();
    expect(d.getByRole('textbox', { name: 'Paikka' })).toHaveValue('Venue X, City Y');
    expect(d.getByRole('combobox', { name: 'Asiakas' })).toHaveValue(clientId);
    // The offer price is only an estimate (owner 2026-12-08): the price starts empty, the estimate is a hint.
    expect(priceBox()).toHaveValue('');
    expect(priceBox()).toHaveAccessibleDescription(/^Arvio: 1\s234,56\s€$/);
    expect(d.getByRole('combobox', { name: 'Myyjä' })).toHaveValue(partnerB().id);
    expect(d.getByRole('combobox', { name: 'Tuottaja' })).toHaveValue(partnerB().id);
    // Focus moves to the first field once the draft has loaded.
    expect(d.getByLabelText('Alkupäivä')).toHaveFocus();
  });

  it('sends the draft merged with the edits, shows the event link and guards a double click', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1', priceCents: 100000 });
    const requests: EventCreate[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith(`/api/offers/${offer.id}/convert`)) {
        void request
          .clone()
          .json()
          .then((b) => requests.push(b as EventCreate));
      }
    });
    const { user } = await openConvert(offer.id);
    const d = within(dialog());
    const venue = d.getByRole('textbox', { name: 'Paikka' });
    await user.clear(venue);
    await user.type(venue, 'Venue Q');
    await user.selectOptions(d.getByRole('combobox', { name: 'Kokoonpano' }), 'Oma kokoonpano');
    const lineup = d.getByRole('textbox', { name: 'Kokoonpanon nimi' });
    // The custom name starts empty: the offer's event name is never put there.
    expect(lineup).toHaveValue('');
    await user.type(lineup, 'Lineup Q');
    await user.selectOptions(d.getByRole('combobox', { name: 'Tuottaja' }), partnerB().id);
    await user.selectOptions(d.getByRole('combobox', { name: 'Asiakas' }), '');
    const price = d.getByRole('textbox', { name: 'Hinta (alv 0 %)' });
    await user.clear(price);
    await user.type(price, '2000');
    await user.dblClick(d.getByRole('button', { name: 'Muuta keikaksi' }));

    expect(await screen.findByText(/Keikka luotu\./)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    server.events.removeAllListeners();
    const events = db.events.events.filter((g) => g.offerId === offer.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      venue: 'Venue Q',
      lineupName: 'Lineup Q',
      producerId: partnerB().id,
      sellerId: partnerA().id,
      priceCents: 200000,
      clientId: null,
    });
    expect(screen.getByRole('link', { name: 'Avaa keikka' })).toHaveAttribute('href', `/gigs/${events[0]!.id}`);
    expect(offer).toMatchObject({ eventId: events[0]!.id, disposition: 'WON' });
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({
      startDate: offer.eventDate,
      venue: 'Venue Q',
      priceCents: 200000,
      lineupTemplateId: null,
      lineupName: 'Lineup Q',
    });
  });

  it('lineup select: active lineups + custom, a preview, and the gig gets the lineup (no custom name)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1', priceCents: 100000 });
    const requests: EventCreate[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith(`/api/offers/${offer.id}/convert`)) {
        void request
          .clone()
          .json()
          .then((b) => requests.push(b as EventCreate));
      }
    });
    const { user } = await openConvert(offer.id);
    const d = within(dialog());
    await user.type(priceBox(), '1500');
    const select = d.getByRole('combobox', { name: 'Kokoonpano' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Valitse kokoonpano',
      'Template A',
      'Template B',
      'Oma kokoonpano',
    ]);
    await user.selectOptions(select, 'Template B');
    expect(d.queryByRole('textbox', { name: 'Kokoonpanon nimi' })).not.toBeInTheDocument();
    expect(select).toHaveAccessibleDescription(/^5 riviä, oletussummat yhteensä 230,00\s€$/);
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));

    expect(await screen.findByText(/Keikka luotu\./)).toBeInTheDocument();
    server.events.removeAllListeners();
    const event = db.events.events.find((g) => g.offerId === offer.id)!;
    expect(event).toMatchObject({ lineupTemplateId: db.reference.lineupTemplates[1]!.id, lineupName: 'Template B' });
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ lineupTemplateId: db.reference.lineupTemplates[1]!.id, lineupName: null });
  });

  it('Cancel and Esc close the modal and create nothing (A1)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const before = db.events.events.length;
    const { user } = await openConvert(offer.id);
    await user.click(within(dialog()).getByRole('button', { name: 'Peruuta' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const opener = screen.getByRole('button', { name: 'Muuta keikaksi: Event 1' });
    expect(opener).toHaveFocus();

    await user.click(opener);
    await within(dialog()).findByRole('textbox', { name: 'Paikka' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.events.events.length).toBe(before);
    expect(offer.eventId).toBeNull();
  });

  it('keeps Tab focus inside the modal', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = await openConvert(offer.id);
    const d = within(dialog());
    d.getByRole('button', { name: 'Peruuta' }).focus();
    await user.tab();
    expect(d.getByRole('button', { name: 'Sulje' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(d.getByRole('button', { name: 'Peruuta' })).toHaveFocus();
  });

  it('requires a lineup choice, and a name for a custom lineup; nothing is sent until then', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const requests: string[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith(`/api/offers/${offer.id}/convert`)) requests.push(request.url);
    });
    const { user } = await openConvertWithPrice(offer.id);
    const d = within(dialog());
    const select = d.getByRole('combobox', { name: 'Kokoonpano' });
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Pakollinen tieto.');

    await user.selectOptions(select, 'Oma kokoonpano');
    const name = d.getByRole('textbox', { name: 'Kokoonpanon nimi' });
    expect(name).toHaveValue('');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(name).toHaveAccessibleDescription('Pakollinen tieto.');
    expect(select).not.toHaveAttribute('aria-invalid');
    await user.type(name, '   ');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(name).toHaveAccessibleDescription('Pakollinen tieto.');
    expect(requests).toHaveLength(0);
    expect(offer.eventId).toBeNull();

    await user.clear(name);
    await user.type(name, 'Lineup Q');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(await screen.findByText(/Keikka luotu\./)).toBeInTheDocument();
    server.events.removeAllListeners();
    expect(requests).toHaveLength(1);
    expect(db.events.events.find((g) => g.offerId === offer.id)).toMatchObject({ lineupName: 'Lineup Q' });
  });

  it('shows client-side and server field errors next to the fields', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = await openConvert(offer.id);
    const d = within(dialog());
    await user.selectOptions(d.getByRole('combobox', { name: 'Kokoonpano' }), 'Oma kokoonpano');
    await user.clear(d.getByRole('textbox', { name: 'Paikka' }));
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(d.getByRole('textbox', { name: 'Paikka' })).toHaveAccessibleDescription('Pakollinen tieto.');
    expect(d.getByRole('textbox', { name: 'Kokoonpanon nimi' })).toHaveAccessibleDescription('Pakollinen tieto.');
    expect(offer.eventId).toBeNull();

    server.use(
      http.post('/api/offers/:id/convert', () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'x', fields: { priceCents: 'NEGATIVE_AMOUNT' } } },
          { status: 400 },
        ),
      ),
    );
    await user.type(d.getByRole('textbox', { name: 'Paikka' }), 'Venue X');
    await user.type(d.getByRole('textbox', { name: 'Kokoonpanon nimi' }), 'Event 1');
    await user.type(priceBox(), '1000');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    await waitFor(() => expect(priceBox()).toHaveAttribute('aria-invalid', 'true'));
    expect(d.getByRole('textbox', { name: 'Paikka' })).not.toHaveAttribute('aria-invalid');
    expect(d.getByRole('button', { name: 'Muuta keikaksi' })).toBeEnabled();
  });

  it('409 ALREADY_CONVERTED on confirm shows the message and a link to the existing event (E1)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = await openConvertWithPrice(offer.id);
    offer.eventId = '00000000-0000-4000-8000-00000000ffff'; // converted elsewhere meanwhile
    await user.selectOptions(within(dialog()).getByRole('combobox', { name: 'Kokoonpano' }), 'Template A');
    await user.click(within(dialog()).getByRole('button', { name: 'Muuta keikaksi' }));
    const d = within(dialog());
    expect(await d.findByText(/Tarjouksesta on jo tehty keikka\./)).toBeInTheDocument();
    expect(await d.findByRole('link', { name: 'Avaa keikka' })).toHaveAttribute(
      'href',
      '/gigs/00000000-0000-4000-8000-00000000ffff',
    );
    expect(d.getByRole('button', { name: 'Muuta keikaksi' })).toBeDisabled();
  });

  it('a stale page opening the modal for a converted offer shows the event link instead (E1)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = renderApp(`/offers/${offer.id}`);
    const opener = await screen.findByRole('button', { name: 'Muuta keikaksi: Event 1' });
    offer.eventId = '00000000-0000-4000-8000-00000000ffff';
    await user.click(opener);
    const d = within(dialog());
    expect(await d.findByText(/Tarjouksesta on jo tehty keikka\./)).toBeInTheDocument();
    expect(await d.findByRole('link', { name: 'Avaa keikka' })).toHaveAttribute(
      'href',
      '/gigs/00000000-0000-4000-8000-00000000ffff',
    );
    expect(d.queryByRole('button', { name: 'Muuta keikaksi' })).not.toBeInTheDocument();
  });

  it('409 OFFER_NOT_CONVERTIBLE on confirm shows the message and refetches the offer (BR-109)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = await openConvertWithPrice(offer.id);
    offer.disposition = 'LOST_PRICE'; // changed elsewhere meanwhile
    await user.selectOptions(within(dialog()).getByRole('combobox', { name: 'Kokoonpano' }), 'Template A');
    await user.click(within(dialog()).getByRole('button', { name: 'Muuta keikaksi' }));
    const d = within(dialog());
    expect(
      await d.findByText('Vain hyväksytyn tarjouksen, jonka päivä ei ole mennyt, voi muuttaa keikaksi.'),
    ).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'Muuta keikaksi' })).toBeDisabled();
    expect(db.events.events.filter((g) => g.offerId === offer.id)).toHaveLength(0);
    await user.click(d.getByRole('button', { name: 'Peruuta' }));
    // The refetched offer is no longer accepted: the page shows no Convert action.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Muuta keikaksi: Event 1' })).not.toBeInTheDocument(),
    );
  });

  it('a stale page opening the modal for an offer that is no longer convertible shows the message (BR-109)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = renderApp(`/offers/${offer.id}`);
    const opener = await screen.findByRole('button', { name: 'Muuta keikaksi: Event 1' });
    offer.disposition = 'PENDING';
    await user.click(opener);
    const d = within(dialog());
    expect(
      await d.findByText('Vain hyväksytyn tarjouksen, jonka päivä ei ole mennyt, voi muuttaa keikaksi.'),
    ).toBeInTheDocument();
    expect(d.queryByRole('textbox', { name: 'Paikka' })).not.toBeInTheDocument();
  });

  it('offers only active partners, plus an inactive prefilled one (BR-111)', async () => {
    partnerC().active = false;
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { unmount } = await openConvert(offer.id);
    expect(optionNames('Myyjä')).toEqual(['Partner A', 'Partner B']);
    unmount();

    // A backend draft may carry an inactive partner; it stays selectable as the prefilled value.
    server.use(
      http.get('/api/offers/:id/event-draft', () => {
        const draft: EventDraft = {
          startDate: `${TEST_YEAR}-06-01`,
          lineupName: 'Event 1',
          venue: 'Venue X',
          sellerId: partnerC().id,
          producerId: partnerA().id,
          priceCents: null,
          clientId,
        };
        return HttpResponse.json(draft);
      }),
    );
    await openConvert(offer.id);
    expect(within(dialog()).getByRole('combobox', { name: 'Myyjä' })).toHaveValue(partnerC().id);
    expect(optionNames('Myyjä')).toEqual(['Partner C', 'Partner A', 'Partner B']);
    expect(optionNames('Tuottaja')).toEqual(['Partner A', 'Partner B']);
  });

  it('"Sopimus tehty" is unchecked by default and sent as contractDone', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const requests: EventCreate[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith(`/api/offers/${offer.id}/convert`)) {
        void request
          .clone()
          .json()
          .then((b) => requests.push(b as EventCreate));
      }
    });
    const { user } = await openConvertWithPrice(offer.id);
    const d = within(dialog());
    const box = d.getByRole('checkbox', { name: 'Sopimus tehty' });
    expect(box).not.toBeChecked();
    await user.click(box);
    await user.selectOptions(d.getByRole('combobox', { name: 'Kokoonpano' }), 'Template A');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(await screen.findByText(/Keikka luotu\./)).toBeInTheDocument();
    server.events.removeAllListeners();
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ contractDone: true });
    expect(db.events.events.find((g) => g.offerId === offer.id)).toMatchObject({ contractDone: true });
  });

  it('converting without ticking it sends contractDone: false', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1' });
    const { user } = await openConvertWithPrice(offer.id);
    const d = within(dialog());
    await user.selectOptions(d.getByRole('combobox', { name: 'Kokoonpano' }), 'Template A');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(await screen.findByText(/Keikka luotu\./)).toBeInTheDocument();
    expect(db.events.events.find((g) => g.offerId === offer.id)).toMatchObject({ contractDone: false });
  });
  it('price is required: empty blocks the convert, the gig gets the typed price, not the estimate (2026-12-08)', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1', priceCents: 500000 });
    const requests: EventCreate[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url.endsWith(`/api/offers/${offer.id}/convert`)) {
        void request
          .clone()
          .json()
          .then((b) => requests.push(b as EventCreate));
      }
    });
    const { user } = await openConvert(offer.id);
    const d = within(dialog());
    expect(priceBox()).toHaveValue('');
    // Both checked in the browser at once (the server reports priceCents first, the lineup only next).
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(priceBox()).toHaveAttribute('aria-invalid', 'true');
    expect(d.getByRole('combobox', { name: 'Kokoonpano' })).toHaveAttribute('aria-invalid', 'true');
    await user.selectOptions(d.getByRole('combobox', { name: 'Kokoonpano' }), 'Template A');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(d.getByRole('combobox', { name: 'Kokoonpano' })).not.toHaveAttribute('aria-invalid');
    expect(priceBox()).toHaveAttribute('aria-invalid', 'true');
    expect(priceBox()).toHaveAccessibleDescription(/Pakollinen tieto\./);
    expect(priceBox()).toHaveAccessibleDescription(/Arvio: 5\s000,00\s€/);
    expect(requests).toHaveLength(0);
    expect(offer.eventId).toBeNull();

    await user.type(priceBox(), '4200');
    await user.click(d.getByRole('button', { name: 'Muuta keikaksi' }));
    expect(await screen.findByText(/Keikka luotu\./)).toBeInTheDocument();
    server.events.removeAllListeners();
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ priceCents: 420000 });
    expect(db.events.events.find((g) => g.offerId === offer.id)).toMatchObject({ priceCents: 420000 });
    // The offer keeps its estimate.
    expect(offer.priceCents).toBe(500000);
  });

  it('shows no estimate hint when the offer has no estimated price', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1', priceCents: null });
    await openConvert(offer.id);
    expect(priceBox()).toHaveValue('');
    expect(priceBox()).not.toHaveAccessibleDescription(/Arvio/);
    expect(within(dialog()).queryByText(/Arvio:/)).not.toBeInTheDocument();
  });

  it('shows a server 400 priceCents REQUIRED next to the price', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1', priceCents: 100000 });
    server.use(
      http.post('/api/offers/:id/convert', () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'x', fields: { priceCents: 'REQUIRED' } } },
          { status: 400 },
        ),
      ),
    );
    const { user } = await openConvertWithPrice(offer.id);
    await user.selectOptions(within(dialog()).getByRole('combobox', { name: 'Kokoonpano' }), 'Template A');
    await user.click(within(dialog()).getByRole('button', { name: 'Muuta keikaksi' }));
    await waitFor(() => expect(priceBox()).toHaveAttribute('aria-invalid', 'true'));
    expect(priceBox()).toHaveAccessibleDescription(/Pakollinen tieto\./);
    expect(offer.eventId).toBeNull();
  });

  it('English: the estimate hint reads "Estimate: …"', async () => {
    const offer = addMockOffer({ clientId, eventName: 'Event 1', priceCents: 100000 });
    signInMock().language = 'en';
    const { user } = renderApp(`/offers/${offer.id}`);
    await user.click(await screen.findByRole('button', { name: /^Convert to gig:/ }));
    const d = within(screen.getByRole('dialog', { name: 'Convert to gig' }));
    const price = await d.findByRole('textbox', { name: 'Price (excl. VAT)' });
    expect(price).toHaveValue('');
    expect(price).toHaveAccessibleDescription(/^Estimate: €?1,000\.00\s?€?$/);
  });
});
