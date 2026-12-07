// TASK-211: role names come from reference.musicianRoles everywhere; new choices offer only active
// roles in configured order; existing data with an inactive role still shows its name.
// Synthetic data only (BR-090).
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n';
import { db } from '../mocks/data';
import { addMockEvent, mockLine, person, TEST_YEAR } from '../test/eventFixtures';
import { seedFreelancerFees } from '../test/freelancerFixtures';
import { renderApp, signInMock } from '../test/renderApp';

const role = (key: string) => db.reference.musicianRoles.find((r) => r.key === key)!;
const optionTexts = (select: HTMLElement) => within(select).getAllByRole('option').map((o) => o.textContent);

const costs = () => screen.getByRole('table', { name: 'Kulut ja miehitys' });
const costLine = (name: string) => within(costs()).getByRole('rowgroup', { name });
const draftType = () =>
  within(within(costs()).getByRole('rowgroup', { name: 'Uusi kulurivi' })).getByRole('combobox', {
    name: 'Tyyppi: Uusi kulurivi',
  });
const musicianGroup = (select: HTMLElement) => within(select).getAllByRole('group')[0]!;

describe('role names and active choices (TASK-211)', () => {
  beforeEach(() => {
    signInMock().selectedYear = TEST_YEAR;
  });

  it('gig page: a renamed role shows its new name; a hidden role is not offered for a new line but its line keeps the name', async () => {
    role('BASS').nameFi = 'Bassokitara';
    role('DRUMS').active = false;
    const event = addMockEvent();
    const { user } = renderApp(`/gigs/${event.id}`);
    await screen.findByRole('table', { name: 'Kulut ja miehitys' });
    expect(await within(costs()).findByRole('rowgroup', { name: 'Bassokitara' })).toBeInTheDocument();
    expect(costLine('Rummut')).toBeInTheDocument();
    expect(within(costs()).queryByRole('rowgroup', { name: 'Basso' })).toBeNull();

    await user.click(screen.getByRole('button', { name: '+ Lisää rivi' }));
    const musicians = optionTexts(musicianGroup(draftType()));
    expect(musicians).toContain('Bassokitara');
    expect(musicians).not.toContain('Rummut');
    expect(musicians.at(-1)).toBe('Oma rooli');
    // Configured order.
    expect(musicians.indexOf('Laulu')).toBeLessThan(musicians.indexOf('Bassokitara'));
  });

  it('a new role appears in the configured order; an unknown key shows the key', async () => {
    db.reference.musicianRoles.unshift({ key: 'ROLE_Q', nameFi: 'Rooli Q', nameEn: 'Role Q', sortOrder: 0, active: true });
    const event = addMockEvent();
    mockLine(event, 'VOC').type = 'ROLE_GONE';
    const { user } = renderApp(`/gigs/${event.id}`);
    await screen.findByRole('table', { name: 'Kulut ja miehitys' });
    expect(await within(costs()).findByRole('rowgroup', { name: 'ROLE_GONE' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Lisää rivi' }));
    expect(optionTexts(musicianGroup(draftType()))[0]).toBe('Rooli Q');
  });

  it('English names (EN falls back to FI)', async () => {
    setLanguage('en');
    const me = signInMock();
    me.language = 'en';
    me.selectedYear = TEST_YEAR;
    role('GUITAR').nameEn = null;
    const event = addMockEvent();
    renderApp(`/gigs/${event.id}`);
    await screen.findByRole('table', { name: 'Costs and staffing' });
    const table = screen.getByRole('table', { name: 'Costs and staffing' });
    expect(await within(table).findByRole('rowgroup', { name: 'Vocals' })).toBeInTheDocument();
    expect(within(table).getByRole('rowgroup', { name: 'Kitara' })).toBeInTheDocument();
  });

  it('person page: a role the person already has stays listed (checked) after it is hidden', async () => {
    role('DJ').active = false;
    renderApp(`/people/${person('Person 8').id}`);
    const roles = await screen.findByRole('group', { name: 'Roolit' });
    await waitFor(() => expect(within(roles).getByRole('checkbox', { name: 'DJ' })).toBeChecked());
  });

  it('person page: hidden roles are not offered to others', async () => {
    role('DJ').active = false;
    renderApp(`/people/${person('Person 1').id}`);
    const roles = await screen.findByRole('group', { name: 'Roolit' });
    await within(roles).findByRole('checkbox', { name: 'Laulu' });
    expect(within(roles).queryByRole('checkbox', { name: 'DJ' })).toBeNull();
  });

  it('people list: role tags and the role filter use the configured names (hidden roles still filterable)', async () => {
    role('DJ').nameFi = 'Levyt';
    role('DJ').active = false;
    const { user } = renderApp('/people');
    const filter = await screen.findByRole('combobox', { name: 'Rooli' });
    await waitFor(() => expect(optionTexts(filter)).toContain('Levyt'));
    await user.selectOptions(filter, 'Levyt');
    const list = await screen.findByRole('table', { name: /Henkilöt/ });
    await waitFor(() => expect(within(list).getAllByRole('row')).toHaveLength(2));
    expect(within(list).getByText('Levyt')).toBeInTheDocument();
  });

  it('lineup editor: the draft type select offers active roles only; an existing line keeps its hidden role', async () => {
    role('DJ').active = false;
    const templateC = db.reference.lineupTemplates.find((l) => l.name === 'Template C')!;
    const { user } = renderApp(`/settings/lineups/${templateC.id}`);
    const lines = await screen.findByRole('table', { name: 'Kokoonpanon rivit' });
    const existing = within(within(lines).getByRole('row', { name: 'DJ' })).getByRole('combobox', { name: 'Tyyppi: DJ' });
    expect(existing).toHaveDisplayValue('DJ');
    await user.click(screen.getByRole('button', { name: 'Lisää rivi' }));
    const draft = within(lines).getByRole('combobox', { name: 'Tyyppi: Uusi rivi' });
    expect(optionTexts(musicianGroup(draft))).not.toContain('DJ');
    expect(optionTexts(musicianGroup(existing))).toContain('DJ');
  });

  it('public freelancer page uses typeNameFi / typeNameEn from the API', async () => {
    const fx = seedFreelancerFees();
    role('VOC').nameFi = 'Päälaulu';
    role('VOC').nameEn = 'Lead vocals';
    const { user } = renderApp(`/f/${fx.token}`);
    const fees = await screen.findByRole('table', { name: 'Palkkiot' });
    await waitFor(() => expect(within(fees).getAllByText('Päälaulu').length).toBeGreaterThan(0));
    await user.click(screen.getByRole('button', { name: 'English' }));
    const feesEn = await screen.findByRole('table', { name: 'Fees' });
    expect(within(feesEn).getAllByText('Lead vocals').length).toBeGreaterThan(0);
  });
});
