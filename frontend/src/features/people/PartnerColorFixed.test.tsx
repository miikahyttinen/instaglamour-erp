// Colours fixed in code (owner decision 2026-12-07, api-contract "Partner colour badges" →
// "Hard-coded colours"). The committed map holds real first names (the only allowed place); these
// tests replace it with a synthetic entry, so no real name appears here (BR-090).
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import { DESKTOP_QUERY, TABLET_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { installMatchMedia } from '../../test/matchMedia';
import { renderApp, signInMock } from '../../test/renderApp';

vi.mock('../../components/partnerColors', () => ({ PARTNER_NAME_COLORS: { accountant: 'TEAL' } }));

const byName = (name: string) => db.partners.find((p) => p.name === name)!;

describe('partner colours fixed in code (synthetic map entry)', () => {
  it('the map wins over the stored colour: person page note + preview, people list badge', async () => {
    signInMock();
    expect(byName('Accountant A').color).toBeNull();
    const { user } = renderApp(`/people/${byName('Accountant A').personId}`);
    const group = await screen.findByRole('group', { name: 'Väri' });
    expect(within(group).getByText('Väri on määritetty koodissa')).toBeInTheDocument();
    expect(group).toHaveAccessibleDescription(/Väri on määritetty koodissa/);
    const preview = group.querySelector<HTMLElement>('.partner-color-preview .partner-badge')!;
    expect(preview).toHaveClass('partner-badge-teal');
    // The radios show the stored value; picking one still saves, the preview stays fixed.
    expect(within(group).getByRole('radio', { name: 'Ei väriä (harmaa)' })).toBeChecked();
    await user.click(within(group).getByRole('radio', { name: 'Punainen' }));
    await waitFor(() => expect(byName('Accountant A').color).toBe('RED'));
    expect(preview).toHaveClass('partner-badge-teal');

    act(() => setLanguage('en'));
    expect(await screen.findByText('Colour is set in code')).toBeInTheDocument();
  });

  it('partners not in the map: stored colour, no note', async () => {
    signInMock();
    renderApp(`/people/${byName('Partner B').personId}`);
    const group = await screen.findByRole('group', { name: 'Väri' });
    expect(within(group).queryByText('Väri on määritetty koodissa')).not.toBeInTheDocument();
    expect(group.querySelector('.partner-color-preview .partner-badge')).toHaveClass('partner-badge-green');
  });

  it('badges elsewhere use the fixed colour (people list)', async () => {
    signInMock();
    installMatchMedia({ [TABLET_QUERY]: true, [DESKTOP_QUERY]: true });
    renderApp('/people');
    const table = await screen.findByRole('table', { name: 'Henkilöt' });
    const link = await within(table).findByRole('link', { name: 'Accountant A' });
    expect(link.closest('.partner-badge')).toHaveClass('partner-badge-teal');
    expect(within(table).getByRole('link', { name: 'Partner A' }).closest('.partner-badge')).toHaveClass('partner-badge-blue');
  });
});
