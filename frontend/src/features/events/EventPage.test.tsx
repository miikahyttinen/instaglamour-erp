import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { errorResponse } from '../../mocks/util';
import { addAutoFinalInvoice, addCostLine, addInvoiceRow, payCostLine } from '../../mocks/eventStore';
import { addMockEvent, partnerA, partnerB, staffMockEvent, TEST_YEAR } from '../../test/eventFixtures';
import { renderApp, signInMock } from '../../test/renderApp';

const section = (name: string) => screen.getByRole('heading', { name, level: 2 }).closest('details')!;
const historyItems = () =>
  within(screen.getByRole('list', { name: 'Muutoshistoria' })).getAllByRole('listitem');

describe('event page (UC-004, UC-007)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  it('shows all sections, economics and collapsible sections', async () => {
    const event = addMockEvent({
      additionalSalesCents: 10000,
      technicalSetup: 'SET_B',
      logistics: 'TAXI',
      houseTechnician: true,
      notes: 'Stage left',
    });
    const { user } = renderApp(`/gigs/${event.id}`);
    expect(await screen.findByRole('heading', { name: 'Template A · Venue X', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('1.6.2030')).toBeInTheDocument();
    expect(screen.getByText('Tuleva')).toBeInTheDocument();
    for (const name of ['Perustiedot', 'Hinta ja lisämyynti', 'Talous', 'Kulut ja miehitys', 'Muutoshistoria']) {
      expect(section(name)).toHaveAttribute('open');
    }
    // Attachments were removed (api-contract "Attachments removed").
    expect(screen.queryByRole('heading', { name: 'Liitteet' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lisää tiedosto' })).not.toBeInTheDocument();
    const basicInfo = within(section('Perustiedot'));
    expect(basicInfo.getByRole('combobox', { name: 'Tekniikka' })).toHaveDisplayValue('Setti B');
    expect(basicInfo.getByRole('combobox', { name: 'Logistiikka' })).toHaveDisplayValue('Taksi');
    expect(basicInfo.getByRole('switch', { name: 'Talon teknikko' })).toBeChecked();
    expect(within(section('Perustiedot')).getByText('Stage left')).toBeInTheDocument();
    const tile = (name: string) => within(section('Talous')).getByRole('region', { name });
    // Total 1 100 €, budgeted costs 4 × 100 € + 3 × 10 € = 430 €, margin 670 € (BR-001…006).
    // Each tile: budget figure, then the actual figure.
    expect(tile('Kokonaishinta')).toHaveTextContent(/1\s100,00\s€/);
    expect(tile('Kulut')).toHaveTextContent(/430,00\s€\s*Budjetti\s*0,00\s€\s*Toteuma/);
    expect(tile('Kate')).toHaveTextContent(/670,00\s€\s*Budjetti\s*1\s100,00\s€\s*Toteuma/);
    expect(tile('Kate-%')).toHaveTextContent(/60,9\s%\s*Budjetti\s*100,0\s%\s*Toteuma/);

    await user.click(within(section('Talous')).getByText('Talous', { selector: 'h2' }));
    expect(section('Talous')).not.toHaveAttribute('open');
  });

  it('section order: costs first (left column), the other sections (right column), the log last', async () => {
    const event = addMockEvent();
    renderApp(`/gigs/${event.id}`);
    await screen.findByRole('heading', { name: 'Template A · Venue X', level: 1 });
    const sections = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(sections).toEqual([
      'Kulut ja miehitys',
      'Perustiedot',
      'Hinta ja lisämyynti',
      'Laskutus',
      'Talous',
      'Muutoshistoria',
    ]);
    // Costs alone in the left column; history outside both columns (full width).
    expect(section('Kulut ja miehitys').parentElement).toHaveClass('event-col-costs');
    expect(section('Kulut ja miehitys').parentElement!.children).toHaveLength(1);
    for (const name of ['Perustiedot', 'Hinta ja lisämyynti', 'Laskutus', 'Talous']) {
      expect(section(name).parentElement).toHaveClass('event-col-side');
    }
    expect(section('Muutoshistoria').parentElement).toHaveClass('event-sections');
  });

  it('has no Edit buttons: basic info and price are inline fields (NFR-8)', async () => {
    const event = addMockEvent();
    renderApp(`/gigs/${event.id}`);
    await screen.findByRole('heading', { name: 'Template A · Venue X', level: 1 });
    const basic = section('Perustiedot');
    const price = section('Hinta ja lisämyynti');
    for (const area of [basic, price]) {
      expect(within(area).queryAllByRole('button')).toHaveLength(0);
    }
    expect(screen.queryByRole('button', { name: 'Muokkaa perustietoja' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Muokkaa hintaa ja lisämyyntiä' })).not.toBeInTheDocument();
    expect(within(basic).getByRole('textbox', { name: 'Kokoonpanon nimi' })).toHaveValue('Template A');
    expect(within(basic).getByRole('textbox', { name: 'Paikka' })).toHaveValue('Venue X');
    expect(within(basic).getByRole('combobox', { name: 'Tekniikka' })).toHaveDisplayValue('–');
    expect(within(basic).getByRole('combobox', { name: 'Logistiikka' })).toHaveDisplayValue('–');
    expect(within(basic).getByRole('switch', { name: 'Talon teknikko' })).not.toBeChecked();
    expect(within(basic).queryByRole('group', { name: 'Tekniikka' })).not.toBeInTheDocument();
    expect(within(basic).getByRole('textbox', { name: 'Muistiinpanot' })).toBeInTheDocument();
    expect(within(price).getByRole('textbox', { name: 'Hinta (alv 0 %)' })).toHaveValue('1000,00');
    expect(within(price).getByRole('textbox', { name: 'Lisämyynti' })).toHaveValue('0,00');
  });

  it('edits basic info in place and shows which Sales/Production lines moved (BR-027)', async () => {
    const event = addMockEvent();
    // A split production line held by Partner B stays where it is.
    addCostLine(db.events, event, { type: 'PRODUCTION', personId: partnerB().personId, description: null, budgetedCents: 1000 }, partnerA().id);
    const { user } = renderApp(`/gigs/${event.id}`);
    await screen.findAllByRole('option', { name: 'Partner C' });
    const basic = section('Perustiedot');

    // Text: blur saves; Enter saves; empty required text is not sent.
    const venue = within(basic).getByRole('textbox', { name: 'Paikka' });
    await user.clear(venue);
    await user.tab();
    expect(await within(basic).findByText('Pakollinen tieto.')).toBeInTheDocument();
    expect(event.venue).toBe('Venue X');
    await user.type(venue, 'Venue Y');
    await user.tab();
    expect(await screen.findByRole('heading', { name: 'Template A · Venue Y', level: 1 })).toBeInTheDocument();
    expect(event.venue).toBe('Venue Y');
    await user.type(within(basic).getByRole('textbox', { name: 'Kokoonpanon nimi' }), ' 2{Enter}');
    await waitFor(() => expect(event.lineupName).toBe('Template A 2'));

    // Technical setup and logistics: one choice, saved on change; '–' clears.
    const setup = within(basic).getByRole('combobox', { name: 'Tekniikka' });
    expect(within(setup).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '–', 'Talon tekniikka', 'Setti A', 'Setti B', 'Setti C',
    ]);
    await user.selectOptions(setup, 'Setti A');
    await waitFor(() => expect(event.technicalSetup).toBe('SET_A'));
    await user.selectOptions(setup, '–');
    await waitFor(() => expect(event.technicalSetup).toBeNull());
    const logistics = within(basic).getByRole('combobox', { name: 'Logistiikka' });
    expect(within(logistics).getAllByRole('option').map((o) => o.textContent)).toEqual([
      '–', 'Oma paku', 'Vuokrapaku', 'Taksi', 'Muu',
    ]);
    await user.selectOptions(logistics, 'Vuokrapaku');
    await waitFor(() => expect(event.logistics).toBe('RENTAL_VAN'));
    // House technician: the switch saves on change.
    await user.click(within(basic).getByRole('switch', { name: 'Talon teknikko' }));
    await waitFor(() => expect(event.houseTechnician).toBe(true));

    // Notes: textarea, blur saves.
    await user.type(within(basic).getByRole('textbox', { name: 'Muistiinpanot' }), 'Stage left');
    await user.tab();
    await waitFor(() => expect(event.notes).toBe('Stage left'));

    // Seller: saves on change; the moved lines are named.
    expect(within(basic).getByText(/maksamattomat Myynti/)).toBeInTheDocument();
    await user.selectOptions(within(basic).getByRole('combobox', { name: 'Myyjä' }), 'Partner C');
    const notice = await screen.findByText('Rivit siirtyivät uudelle henkilölle:');
    expect(notice.parentElement).toHaveTextContent('Muutokset tallennettu.');
    expect(notice.parentElement).toHaveTextContent('Myynti: Partner A → Partner C');
    expect(notice.parentElement).not.toHaveTextContent('Tuotanto');

    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Myyjä: Partner A → Partner C'));
    expect(historyItems()[0]).toHaveTextContent('Siirrettyjä Myynti- / Tuotanto-rivejä: 1');
    expect(historyItems().some((li) => /Paikka: Venue X → Venue Y/.test(li.textContent ?? ''))).toBe(true);
    const historyText = historyItems().map((li) => li.textContent ?? '');
    expect(historyText.some((text) => text.includes('Tekniikka: – → Setti A'))).toBe(true);
    expect(historyText.some((text) => text.includes('Tekniikka: Setti A → –'))).toBe(true);
    expect(historyText.some((text) => text.includes('Logistiikka: – → Vuokrapaku'))).toBe(true);
    expect(historyText.some((text) => text.includes('Talon teknikko: ei → kyllä'))).toBe(true);
  });

  it('edits price and additional sales in place; total, economics and history update (UC-007)', async () => {
    const event = addMockEvent();
    const { user } = renderApp(`/gigs/${event.id}`);
    await screen.findByRole('heading', { name: 'Template A · Venue X', level: 1 });
    const form = section('Hinta ja lisämyynti');
    const totalTile = () => within(section('Talous')).getByRole('region', { name: 'Kokonaishinta' });
    const price = within(form).getByRole('textbox', { name: 'Hinta (alv 0 %)' });
    await user.clear(price);
    await user.type(price, '2000{Enter}');
    await waitFor(() => expect(totalTile()).toHaveTextContent(/2\s000,00\s€/));
    expect(within(form).getByRole('group', { name: 'Kokonaishinta' })).toHaveTextContent(/2\s000,00\s€/);
    expect(price).toHaveValue('2000,00');

    const sales = within(form).getByRole('textbox', { name: 'Lisämyynti' });
    await user.clear(sales);
    await user.type(sales, '-1');
    await user.tab();
    expect(await within(form).findByText('Summa ei voi olla negatiivinen.')).toBeInTheDocument();
    expect(event.additionalSalesCents).toBe(0);
    await user.clear(sales);
    await user.type(sales, '100');
    await user.tab();
    await waitFor(() => expect(totalTile()).toHaveTextContent(/2\s100,00\s€/));
    expect(within(form).queryByText('Summa ei voi olla negatiivinen.')).not.toBeInTheDocument();
    await user.type(within(form).getByRole('textbox', { name: 'Lisämyynnin kuvaus' }), 'Extra set');
    await user.tab();
    await waitFor(() => expect(event.additionalSalesDescription).toBe('Extra set'));

    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Lisämyynnin kuvaus: – → Extra set'));
    const texts = historyItems().map((li) => li.textContent ?? '');
    expect(texts.some((x) => /Hinta: 1\s000,00\s€ → 2\s000,00\s€/.test(x))).toBe(true);
    expect(texts.some((x) => /Lisämyynti: 0,00\s€ → 100,00\s€/.test(x))).toBe(true);
  });

  it('cancel requires a reason and reminds to adjust the price; uncancel keeps the history (UC-010, UC-012)', async () => {
    const event = addMockEvent();
    const { user } = renderApp(`/gigs/${event.id}`);
    await user.click(await screen.findByRole('button', { name: 'Peru keikka' }));
    const dialog = screen.getByRole('dialog', { name: 'Peru keikka' });
    const confirm = within(dialog).getByRole('button', { name: 'Peru keikka' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: 'Syy' }), '   ');
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: 'Syy' }), 'Client called off');
    await user.click(confirm);

    expect(await screen.findByText(/Muuta hinta ja lisämyynti vastaamaan/)).toBeInTheDocument();
    expect(screen.getByText('Peruttu', { selector: '.tag' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Siirrä' })).not.toBeInTheDocument();
    // The cancelled event's price stays editable in place.
    const price = within(section('Hinta ja lisämyynti')).getByRole('textbox', { name: 'Hinta (alv 0 %)' });
    expect(price).toBeEnabled();
    await user.clear(price);
    await user.type(price, '100{Enter}');
    await waitFor(() => expect(event.priceCents).toBe(10000));

    await user.click(screen.getByRole('button', { name: 'Palauta myydyksi' }));
    const uncancel = screen.getByRole('dialog', { name: 'Palauta keikka myydyksi' });
    await user.type(within(uncancel).getByRole('textbox', { name: 'Syy' }), 'Back on');
    await user.click(within(uncancel).getByRole('button', { name: 'Palauta myydyksi' }));
    expect(await screen.findByText('Keikka palautettu myydyksi.')).toBeInTheDocument();

    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Palautettu myydyksi'));
    expect(historyItems()[0]).toHaveTextContent('Syy: Back on');
    expect(historyItems()[1]).toHaveTextContent(/Hinta: 1\s000,00\s€ → 100,00\s€/);
    expect(historyItems()[2]).toHaveTextContent('Peruttu');
    expect(historyItems()[2]).toHaveTextContent('Syy: Client called off');
  });

  it('Laskutus card under the price card: add, edit and remove invoice rows; figures (Invoicing v3)', async () => {
    // A played gig (past date): "Osittain laskutettu" applies to played gigs only.
    const event = addMockEvent({ startDate: '2020-06-01' });
    const { user } = renderApp(`/gigs/${event.id}`);
    await screen.findByRole('heading', { name: 'Template A · Venue X', level: 1 });
    // Directly after the price section; the old status select and prepayment field are gone.
    const sections = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(sections.indexOf('Laskutus')).toBe(sections.indexOf('Hinta ja lisämyynti') + 1);
    const card = within(section('Laskutus'));
    expect(card.queryByRole('combobox', { name: 'Laskutus' })).not.toBeInTheDocument();
    expect(card.queryByRole('textbox', { name: 'Ennakkomaksu' })).not.toBeInTheDocument();
    expect(card.getByText('Ei laskurivejä.')).toBeInTheDocument();
    const total = (name: string) => card.getByText(name, { selector: 'dt' }).nextElementSibling!;
    expect(total('Lähetetty')).toHaveTextContent(/0,00\s€/);
    expect(total('Lähettämättä')).toHaveTextContent(/0,00\s€/);
    // No payment figures any more.
    expect(card.queryByText('Maksettu')).not.toBeInTheDocument();
    expect(card.queryByText('Avoimet')).not.toBeInTheDocument();
    const balance = () => card.getByRole('group', { name: 'Laskuttamatta' });
    expect(balance()).toHaveTextContent(/1\s000,00\s€/);
    // One invoicing state tag on top.
    const stateGroup = () => card.getByRole('group', { name: 'Laskutuksen tila' });
    const state = () => within(stateGroup());
    const expectState = (label: string, toneClass: string) => {
      expect(stateGroup().querySelectorAll('.tag')).toHaveLength(1);
      expect(state().getByText(label)).toHaveClass('tag', toneClass);
    };
    // No rows yet: a dash, no tag (owner decision 2026-11-07).
    expect(stateGroup().querySelectorAll('.tag')).toHaveLength(0);
    expect(stateGroup()).toHaveTextContent('–');

    // Add: required fields checked client-side; status defaults to "Lähettämättä".
    await user.click(card.getByRole('button', { name: '+ Lisää laskurivi' }));
    const form = within(card.getByRole('form', { name: 'Lisää laskurivi' }));
    expect(form.getByRole('combobox', { name: 'Tila' })).toHaveDisplayValue('Lähettämättä');
    await user.click(form.getByRole('button', { name: 'Lisää laskurivi' }));
    expect(form.getAllByText('Pakollinen tieto.').length).toBe(2);
    await user.type(form.getByRole('textbox', { name: 'Kuvaus' }), 'Ennakko');
    await user.type(form.getByRole('textbox', { name: 'Summa' }), '400');
    await user.click(form.getByRole('button', { name: 'Lisää laskurivi' }));

    const row = await card.findByRole('row', { name: /Ennakko/ });
    expect(card.queryByRole('form')).not.toBeInTheDocument();
    const status = within(row).getByRole('combobox', { name: 'Tila: Ennakko' });
    expect(status).toHaveDisplayValue('Lähettämättä');
    expect(within(row).getAllByRole('option').map((o) => o.textContent)).toEqual(['Lähettämättä', 'Lähetetty']);
    expect(status.closest('.inline-field')).toHaveClass('tone-yellow');
    await waitFor(() => expectState('Avoimia laskuja', 'tag-yellow'));
    expect(total('Lähettämättä')).toHaveTextContent(/400,00\s€/);
    // A row added by hand has no "automaattinen" hint.
    expect(within(row).queryByText('automaattinen')).not.toBeInTheDocument();
    // Who / when: the partner as a badge (api-contract "Partner colour badges").
    const changed = row.querySelector('.invoice-row-changed')!;
    expect(changed).toHaveTextContent(new RegExp(`^${partnerA().name} \\d+\\.\\d+\\.\\d{4} klo `));
    expect(within(changed as HTMLElement).getByText(partnerA().name)).toHaveClass('partner-badge');
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent(/Laskurivi lisätty.*Ennakko · 400,00\s€ · Lähettämättä/));

    // Status → Lähetetty: green; sent total follows, Laskuttamatta = total − sent.
    await user.selectOptions(status, 'Lähetetty');
    await waitFor(() => expect(total('Lähetetty')).toHaveTextContent(/400,00\s€/));
    expect(total('Lähettämättä')).toHaveTextContent(/0,00\s€/);
    expectState('Osittain laskutettu', 'tag-info');
    expect(balance()).toHaveTextContent(/600,00\s€/);
    expect(status.closest('.inline-field')).toHaveClass('tone-ok');
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Ennakko: Tila: Lähettämättä → Lähetetty'));

    // Amount and description edit inline; more sent than the total → negative warning.
    const amount = within(row).getByRole('textbox', { name: 'Summa: Ennakko' });
    await user.clear(amount);
    await user.type(amount, '1200{Enter}');
    await waitFor(() => expect(balance()).toHaveTextContent(/[-−]200,00\s€/));
    expectState('Laskutettu', 'tag-ok-strong');
    expect(balance()).toHaveClass('event-balance-negative');
    expect(card.getByRole('note')).toHaveTextContent('Laskutettu enemmän kuin kokonaishinta.');
    // Zero is blocked client-side.
    await user.clear(amount);
    await user.type(amount, '0{Enter}');
    await waitFor(() => expect(amount).toHaveAttribute('aria-invalid', 'true'));
    expect(db.events.invoiceRows.find((r) => r.eventId === event.id)!.amountCents).toBe(120000);
    await user.keyboard('{Escape}');

    // Remove with a confirmation.
    await user.click(within(row).getByRole('button', { name: 'Poista: Ennakko' }));
    const dialog = screen.getByRole('dialog', { name: 'Poista laskurivi' });
    expect(dialog).toHaveTextContent(/Poistetaanko laskurivi Ennakko · 1\s200,00\s€ · Lähetetty\?/);
    await user.click(within(dialog).getByRole('button', { name: 'Poista' }));
    expect(await card.findByText('Ei laskurivejä.')).toBeInTheDocument();
    expect(balance()).toHaveTextContent(/1\s000,00\s€/);
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Laskurivi poistettu'));
  });

  it('automatic "Loppulasku" row shows an "automaattinen" hint; its history entry is "Automaattinen"', async () => {
    const event = addMockEvent({ startDate: '2020-06-01', venue: 'Venue Auto' });
    addInvoiceRow(db.events, event, { description: 'Ennakko', amountCents: 30000, status: 'SENT' }, partnerA().id);
    addAutoFinalInvoice(db.events, event);
    renderApp(`/gigs/${event.id}`);
    const auto = await screen.findByRole('row', { name: /Loppulasku/ });
    expect(within(auto).getByText('automaattinen')).toHaveAttribute('title', 'Luotu automaattisesti 48 h keikan jälkeen');
    expect(within(auto).getByRole('combobox', { name: 'Tila: Loppulasku' })).toHaveDisplayValue('Lähettämättä');
    expect(within(auto).getByRole('textbox', { name: 'Summa: Loppulasku' })).toHaveValue('700,00');
    expect(within(screen.getByRole('row', { name: /Ennakko/ })).queryByText('automaattinen')).not.toBeInTheDocument();
    const card = within(section('Laskutus'));
    expect(within(card.getByRole('group', { name: 'Laskutuksen tila' })).getByText('Avoimia laskuja')).toHaveClass('tag-yellow');
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent(/Laskurivi lisätty.*Automaattinen/));
    expect(historyItems()[0]).toHaveTextContent(/Loppulasku · 700,00\s€ · Lähettämättä/);
    expect(historyItems()[0]).toHaveTextContent('Luotu automaattisesti');
  });

  it('upcoming gig with no invoice rows shows "–" (partly invoiced is for played gigs only)', async () => {
    const upcoming = addMockEvent({ venue: 'Venue Soon' });
    renderApp(`/gigs/${upcoming.id}`);
    const group = await within(await waitFor(() => section('Laskutus'))).findByRole('group', { name: 'Laskutuksen tila' });
    expect(group.querySelector('.tag')).toBeNull();
    expect(group).toHaveTextContent('–');
  });

  it('invoice rows stay editable on a cancelled gig (cancellation fee)', async () => {
    const cancelled = addMockEvent({ venue: 'Venue Gone' });
    cancelled.status = 'CANCELLED';
    const fee = addInvoiceRow(db.events, cancelled, { description: 'Cancellation fee', amountCents: 30000 }, partnerA().id);
    const { user } = renderApp(`/gigs/${cancelled.id}`);
    expect(await screen.findByText('Peruttu', { selector: '.tag' })).toHaveClass('tag-danger');
    const status = within(section('Laskutus')).getByRole('combobox', { name: 'Tila: Cancellation fee' });
    expect(status).toBeEnabled();
    await user.selectOptions(status, 'Lähetetty');
    await waitFor(() => expect(fee.status).toBe('SENT'));
    expect(status.closest('.inline-field')).toHaveClass('tone-ok');
  });

  it('a new cost line typed in the draft row updates the economics and the log (TASK-179)', async () => {
    const event = addMockEvent();
    const { user } = renderApp(`/gigs/${event.id}`);
    await screen.findByRole('heading', { name: 'Template A · Venue X', level: 1 });
    const tile = (name: string) => within(section('Talous')).getByRole('region', { name });
    expect(tile('Kulut')).toHaveTextContent(/430,00\s€\s*Budjetti/);
    await user.click(within(section('Kulut ja miehitys')).getByRole('button', { name: '+ Lisää rivi' }));
    // No separate form, no Save / Cancel buttons: a row in the table.
    expect(screen.queryByRole('form', { name: 'Uusi kulurivi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Peruuta' })).not.toBeInTheDocument();
    const draft = within(screen.getByRole('table', { name: 'Kulut ja miehitys' })).getByRole('rowgroup', {
      name: 'Uusi kulurivi',
    });
    await user.selectOptions(within(draft).getByRole('combobox', { name: 'Tyyppi: Uusi kulurivi' }), 'Rummut');
    await user.type(within(draft).getByRole('textbox', { name: 'Budjetti: Uusi kulurivi' }), '70');
    await user.click(document.body);
    await waitFor(() => expect(tile('Kulut')).toHaveTextContent(/500,00\s€\s*Budjetti/));
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Kulurivi lisätty'));
  });

  it('deleted gigs have no "add line" button', async () => {
    const deleted = addMockEvent({ venue: 'Venue Del' });
    deleted.deletedAt = '2030-06-03T10:00:00Z';
    renderApp(`/gigs/${deleted.id}`);
    await screen.findByRole('table', { name: 'Kulut ja miehitys' });
    expect(screen.queryByRole('button', { name: '+ Lisää rivi' })).not.toBeInTheDocument();
  });

  it('deleted gigs show invoice rows read-only', async () => {
    const deleted = addMockEvent({ venue: 'Venue Del' });
    const sent = addInvoiceRow(db.events, deleted, { description: 'Invoice', amountCents: 100000, status: 'SENT' }, partnerA().id);
    sent.statusAt = '2030-06-02T10:00:00Z';
    deleted.deletedAt = '2030-06-03T10:00:00Z';
    renderApp(`/gigs/${deleted.id}`);
    const row = await screen.findByRole('row', { name: /Invoice/ });
    const card = within(section('Laskutus'));
    expect(within(row).getByText('Lähetetty', { selector: '.tag' })).toHaveClass('tag-ok');
    expect(within(row).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    expect(row.querySelector('.invoice-row-changed')).toHaveTextContent(new RegExp(`^${partnerA().name} 2\\.6\\.2030 klo `));
    expect(card.queryByRole('button', { name: '+ Lisää laskurivi' })).not.toBeInTheDocument();
    expect(card.getByRole('group', { name: 'Laskuttamatta' })).toHaveTextContent(/0,00\s€/);
  });

  it('moves an event, shows overlap warnings and logs old and new dates (UC-009)', async () => {
    const other = addMockEvent({ startDate: `${TEST_YEAR}-07-01`, venue: 'Venue Y', lineupTemplateId: db.reference.lineupTemplates[1]!.id });
    staffMockEvent(other, ['Person 1']);
    const event = addMockEvent();
    staffMockEvent(event, ['Person 1', 'Person 2']);
    const { user } = renderApp(`/gigs/${event.id}`);
    await user.click(await screen.findByRole('button', { name: 'Siirrä' }));
    const dialog = screen.getByRole('dialog', { name: 'Siirrä keikka' });
    const start = within(dialog).getByLabelText('Uusi alkupäivä');
    await user.clear(start);
    await user.type(start, `${TEST_YEAR}-07-01`);
    await user.type(within(dialog).getByLabelText('Uusi loppupäivä'), `${TEST_YEAR}-06-30`);
    await user.click(within(dialog).getByRole('button', { name: 'Siirrä' }));
    expect(within(dialog).getByText('Loppupäivä ei voi olla ennen alkupäivää.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Uusi loppupäivä'));
    await user.type(within(dialog).getByRole('textbox', { name: 'Syy (valinnainen)' }), 'Venue asked');
    await user.click(within(dialog).getByRole('button', { name: 'Siirrä' }));

    expect(await screen.findByText('Keikka siirretty.')).toBeInTheDocument();
    const warning = screen.getByText('Päällekkäinen keikka').closest('[role="alert"]')!;
    expect(warning).toHaveTextContent('Person 1 on samaan aikaan myös keikalla (1.7.2030): Template B');
    // Partner A is on both events' Sales/Production lines: internal lines never warn (BR-022).
    expect(warning).not.toHaveTextContent('Partner A');
    expect(within(warning as HTMLElement).getAllByRole('link', { name: 'Template B' })[0]).toHaveAttribute(
      'href',
      `/gigs/${other.id}`,
    );
    expect(screen.getByText('1.7.2030', { selector: '.event-header-date' })).toBeInTheDocument();
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Siirretty'));
    expect(historyItems()[0]).toHaveTextContent('1.6.2030 → 1.7.2030');
    expect(historyItems()[0]).toHaveTextContent('Syy: Venue asked');
    expect(within(section('Kulut ja miehitys')).getAllByDisplayValue('Person 1').length).toBe(1);
  });

  it('deletes with a reason; the deleted event is read-only and can be restored (UC-025)', async () => {
    const event = addMockEvent({ venue: 'Venue Gone' });
    payCostLine(db.events, db.events.costLines.find((l) => l.eventId === event.id)!, 10000, partnerA().id);
    const { user } = renderApp(`/gigs/${event.id}`);
    await user.click(await screen.findByRole('button', { name: 'Poista keikka' }));
    const dialog = screen.getByRole('dialog', { name: 'Poista keikka' });
    expect(within(dialog).getByRole('button', { name: 'Poista keikka' })).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: 'Syy' }), 'Duplicate');
    await user.click(within(dialog).getByRole('button', { name: 'Poista keikka' }));

    expect(await screen.findByText(/Keikka poistettu/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: `Keikat ${TEST_YEAR}` })).toBeInTheDocument();
    expect(event.deletedAt).not.toBeNull();

    renderApp(`/gigs/${event.id}`);
    expect(await screen.findAllByText(/Keikka on poistettu/)).not.toHaveLength(0);
    // The first render (event list after delete) is still mounted: check the latest event page.
    const last = (role: string, name: string) => screen.getAllByRole(role, { name }).at(-1)!;
    expect(last('textbox', 'Paikka')).toBeDisabled();
    expect(last('textbox', 'Hinta (alv 0 %)')).toBeDisabled();
    expect(last('combobox', 'Myyjä')).toBeDisabled();
    expect(last('combobox', 'Tekniikka')).toBeDisabled();
    expect(last('combobox', 'Logistiikka')).toBeDisabled();
    expect(last('switch', 'Talon teknikko')).toBeDisabled();
    expect(screen.queryAllByRole('button', { name: /^Merkitse maksetuksi/ })).toHaveLength(0);
    const restore = screen.getAllByRole('button', { name: 'Palauta keikka' }).at(-1)!;
    await user.click(restore);
    expect(await screen.findByText('Keikka palautettu poistosta.')).toBeInTheDocument();
    // All data is back, including the payment (AC-3).
    const paidAmounts = await screen.findAllByRole('textbox', { name: /^Toteutunut summa: / });
    expect(paidAmounts.map((el) => (el as HTMLInputElement).value)).toContain('100,00');
  });

  it('seller/producer offer active partners plus the current removed one (BR-111)', async () => {
    const c = db.partners.find((p) => p.name === 'Partner C')!;
    c.active = false;
    const event = addMockEvent({ sellerId: c.id });
    renderApp(`/gigs/${event.id}`);
    await screen.findAllByRole('option', { name: 'Partner B' });
    const basic = section('Perustiedot');
    const names = (select: HTMLElement) =>
      within(select).getAllByRole('option').map((o) => o.textContent);
    const seller = within(basic).getByRole('combobox', { name: 'Myyjä' });
    expect(seller).toHaveDisplayValue('Partner C');
    expect(names(seller)).toEqual(['Partner C', 'Partner A', 'Partner B']);
    const producer = within(basic).getByRole('combobox', { name: 'Tuottaja' });
    expect(producer).toHaveDisplayValue('Partner A');
    expect(names(producer)).toEqual(['Partner A', 'Partner B']);
  });

  it('shows not found for an unknown event', async () => {
    renderApp('/gigs/00000000-0000-4000-8000-999999999999');
    expect(await screen.findByRole('alert')).toHaveTextContent('Tietoa ei löytynyt.');
  });

  it('"Sopimus tehty" is saved immediately and logged; a failed save shows an inline error', async () => {
    const event = addMockEvent();
    const { user } = renderApp(`/gigs/${event.id}`);
    const box = await within(await waitFor(() => section('Perustiedot'))).findByRole('checkbox', { name: 'Sopimus tehty' });
    expect(box).not.toBeChecked();
    await user.click(box);
    await waitFor(() => expect(event.contractDone).toBe(true));
    await waitFor(() => expect(historyItems()[0]).toHaveTextContent('Sopimus tehty: ei → kyllä'));

    server.use(http.patch('/api/events/:id', () => errorResponse(500, 'VALIDATION_ERROR', 'boom')));
    await user.click(screen.getByRole('checkbox', { name: 'Sopimus tehty' }));
    expect(await screen.findByText(/./, { selector: '.inline-check .field-error' })).toBeInTheDocument();
    expect(event.contractDone).toBe(true);
  });
});
