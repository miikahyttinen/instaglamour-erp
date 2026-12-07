// Partner badge colour picker on the person page (api-contract "Partner colour badges", TASK-205).
// Synthetic data only (BR-090): Partner A (BLUE), Partner B (GREEN), Partner C (PINK), Accountant A (null).
import { act, screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { errorResponse } from '../../mocks/util';
import { referenceKey } from '../../reference/useReference';
import { person } from '../../test/eventFixtures';
import { renderApp, signInMock } from '../../test/renderApp';
import type { ReferenceData } from '../../api/types';

const byName = (name: string) => db.partners.find((p) => p.name === name)!;
const FI_NAMES = ['Punainen', 'Oranssi', 'Keltainen', 'Vihreä', 'Sininen', 'Violetti', 'Vaaleanpunainen', 'Turkoosi', 'Ei väriä (harmaa)'];

function recordPatches() {
  const bodies: unknown[] = [];
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'PATCH' && new URL(request.url).pathname.endsWith('/partner')) {
      void request.clone().json().then((b: unknown) => bodies.push(b));
    }
  });
  return bodies;
}

async function openPerson(name: string) {
  signInMock();
  const view = renderApp(`/people/${byName(name).personId}`);
  const group = await screen.findByRole('group', { name: 'Väri' });
  return { ...view, group };
}

const preview = () => document.querySelector<HTMLElement>('.partner-color-preview .partner-badge')!;

describe('partner colour picker (TASK-205)', () => {
  afterEach(() => {
    server.events.removeAllListeners();
  });

  it('8 colours + none as radios with FI names; the current colour is checked; preview badge', async () => {
    const { group } = await openPerson('Partner B');
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(FI_NAMES);
    expect(within(group).getByRole('radio', { name: 'Vihreä' })).toBeChecked();
    expect(preview()).toHaveTextContent('Partner B');
    expect(preview()).toHaveClass('partner-badge-green');
    expect(group).toHaveAccessibleDescription('Nimi näkyy tämän värisenä merkkinä kaikkialla sovelluksessa.');
  });

  it('a click saves via PATCH, shows saved, updates the preview and the reference partners', async () => {
    const patches = recordPatches();
    const { user, group, queryClient } = await openPerson('Partner B');
    await user.click(within(group).getByRole('radio', { name: 'Punainen' }));
    expect(preview()).toHaveClass('partner-badge-red');
    await waitFor(() => expect(byName('Partner B').color).toBe('RED'));
    expect(patches).toEqual([{ color: 'RED' }]);
    await waitFor(() => expect(group.querySelector('.inline-state')).toHaveClass('is-saved'));
    expect(await screen.findByText('Väri: tallennettu')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        queryClient.getQueryData<ReferenceData>(referenceKey)?.partners.find((p) => p.name === 'Partner B')?.color,
      ).toBe('RED'),
    );

    // "None" saves null → neutral grey.
    await user.click(within(group).getByRole('radio', { name: 'Ei väriä (harmaa)' }));
    await waitFor(() => expect(byName('Partner B').color).toBeNull());
    expect(patches.at(-1)).toEqual({ color: null });
    expect(preview()).toHaveAttribute('data-partner-color', 'NONE');
  });

  it('keyboard: arrow keys move the choice and save it', async () => {
    const patches = recordPatches();
    const { user, group } = await openPerson('Partner B');
    within(group).getByRole('radio', { name: 'Vihreä' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(within(group).getByRole('radio', { name: 'Sininen' })).toHaveFocus();
    await waitFor(() => expect(byName('Partner B').color).toBe('BLUE'));
    expect(patches).toEqual([{ color: 'BLUE' }]);
  });

  it('a failed save shows the error and keeps the stored colour', async () => {
    server.use(http.patch('/api/people/:id/partner', () => errorResponse(404, 'NOT_FOUND', 'Gone')));
    const { user, group } = await openPerson('Partner B');
    await user.click(within(group).getByRole('radio', { name: 'Keltainen' }));
    expect(await within(group).findByText(/./, { selector: '.field-error' })).toBeInTheDocument();
    expect(group.querySelector('.inline-state')).toHaveClass('is-error');
    expect(await screen.findByText(/^Väri: /, { selector: '[role="status"]' })).toBeInTheDocument();
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(byName('Partner B').color).toBe('GREEN');
  });

  it('a 400 INVALID_VALUE on color shows the field text', async () => {
    server.use(
      http.patch('/api/people/:id/partner', () =>
        errorResponse(400, 'VALIDATION_ERROR', 'Invalid', { color: 'INVALID_VALUE' }),
      ),
    );
    const { user, group } = await openPerson('Partner B');
    await user.click(within(group).getByRole('radio', { name: 'Turkoosi' }));
    expect(await within(group).findByText('Virheellinen arvo.')).toHaveClass('field-error');
    expect(byName('Partner B').color).toBe('GREEN');
  });

  it('EN colour names; removed partners and accountants have the picker, people without a record not', async () => {
    const { group } = await openPerson('Accountant A');
    expect(within(group).getByRole('radio', { name: 'Ei väriä (harmaa)' })).toBeChecked();
    act(() => setLanguage('en'));
    const en = await screen.findByRole('group', { name: 'Colour' });
    expect(within(en).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual([
      'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Teal', 'No colour (grey)',
    ]);
  });

  it('no picker for a person without a partner record', async () => {
    signInMock();
    renderApp(`/people/${person('Person 1').id}`);
    await screen.findByRole('heading', { level: 1, name: 'Person 1' });
    expect(screen.queryByRole('group', { name: 'Väri' })).not.toBeInTheDocument();
  });

  it('a removed partner keeps the picker (the PATCH works for inactive partners)', async () => {
    byName('Partner C').active = false;
    const patches = recordPatches();
    const { user, group } = await openPerson('Partner C');
    await user.click(within(group).getByRole('radio', { name: 'Violetti' }));
    await waitFor(() => expect(byName('Partner C').color).toBe('PURPLE'));
    expect(patches).toEqual([{ color: 'PURPLE' }]);
  });
});
