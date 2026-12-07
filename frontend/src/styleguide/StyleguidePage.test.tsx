import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp';

// The page is lazy-loaded and large: under full parallel load (one worker per file) its first
// render can take seconds, so the tests get 15 s and the first find waits up to 10 s.
const FIRST_RENDER = { timeout: 10_000 };

describe('/styleguide (dev only)', { timeout: 15_000 }, () => {
  it('renders without signing in and shows every component in both themes', async () => {
    const { container, user } = renderApp('/styleguide');
    expect(await screen.findAllByRole('heading', { level: 1, name: 'Page title' }, FIRST_RENDER)).toHaveLength(2);
    const panels = container.querySelectorAll<HTMLElement>('.sg-panel');
    expect([...panels].map((p) => p.dataset.theme)).toEqual(['dark', 'light']);

    for (const panel of panels) {
      const p = within(panel);
      for (const section of [
        'App shell: sidebar, top bar, drawer',
        'Type scale (Layout v2)',
        'Layout spacing',
        'StatGrid: 12 columns, spans',
        'FieldList: one label column per section',
        'Logo',
        'Colour tokens',
        'Typography',
        'Buttons',
        'Form controls (Field + native inputs)',
        'Inline editing (save on blur)',
        'Status tags',
        'Partner badges',
        'Notices',
        'Stat tiles + mini bars (StatGrid / StatTile)',
        'Data table (DataTable; phone < 600 px = compact rows)',
        'Excel table (ExcelTable: sort, column filters, column priorities)',
        'Dialog (bottom sheet on phone)',
        'Icons (lucide-react, 16 px, stroke 1.5)',
      ]) {
        expect(p.getByRole('heading', { level: 2, name: section })).toBeInTheDocument();
      }
      expect(p.getByRole('table', { name: 'Demo events' })).toBeInTheDocument();
      expect(p.getByRole('table', { name: 'Demo Excel table' })).toBeInTheDocument();
      // Every inline component.
      expect(p.getByRole('textbox', { name: 'InlineText · venue' })).toBeInTheDocument();
      expect(p.getByRole('textbox', { name: 'InlineTextarea · notes' })).toBeInTheDocument();
      expect(p.getByRole('textbox', { name: 'InlineMoney · price (required)' })).toBeInTheDocument();
      expect(p.getByRole('textbox', { name: 'InlineHours · hours' })).toBeInTheDocument();
      expect(p.getByLabelText('InlineDate · due date')).toBeInTheDocument();
      expect(p.getByRole('combobox', { name: 'InlineSelect · person' })).toBeInTheDocument();
      expect(p.getByRole('checkbox', { name: 'InlineCheckbox · active' })).toBeInTheDocument();
      expect(p.getByRole('switch', { name: 'InlineSwitch · joins load-in' })).toBeInTheDocument();
      expect(p.getByRole('group', { name: 'InlineCheckboxGroup · setup' })).toBeInTheDocument();
      expect(p.getByRole('table', { name: 'Inline demo rows' })).toBeInTheDocument();
      // Partner badges: the eight colours + null (neutral grey).
      expect([...panel.querySelectorAll<HTMLElement>('.sg-tag-demo .partner-badge')].map((b) => b.dataset.partnerColor)).toEqual([
        'RED', 'ORANGE', 'YELLOW', 'GREEN', 'BLUE', 'PURPLE', 'PINK', 'TEAL', 'NONE',
      ]);
      // Sidebar demos: expanded + collapsed + interactive rail.
      expect(p.getAllByRole('navigation', { name: 'Päävalikko' })).toHaveLength(3);
      expect(panel.querySelectorAll('.sg-shell.is-collapsed')).toHaveLength(1);
      // Layout v2.1: account controls in the two top-bar demos, not in the rails.
      expect(p.getAllByRole('button', { name: 'Kirjaudu ulos' })).toHaveLength(2);
      for (const rail of panel.querySelectorAll<HTMLElement>('aside.sidebar')) {
        expect(within(rail).queryByRole('button', { name: 'Kirjaudu ulos' })).toBeNull();
      }
    }

    // Only one theme.
    await user.click(screen.getByRole('button', { name: 'light' }));
    expect([...container.querySelectorAll<HTMLElement>('.sg-panel')].map((p) => p.dataset.theme)).toEqual([
      'light',
    ]);

    // Sorting and the dialog work.
    const table = screen.getByRole('table', { name: 'Demo events' });
    await user.click(within(table).getByRole('button', { name: 'Price' }));
    expect(within(table).getByRole('columnheader', { name: 'Price' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );
    await user.click(screen.getByRole('button', { name: 'Open dialog' }));
    expect(screen.getByRole('dialog', { name: 'Delete event' })).toBeInTheDocument();
  });

  it('interactive rail collapses, and the drawer demo opens and closes', async () => {
    const { user, container } = renderApp('/styleguide');
    await user.click(await screen.findByRole('button', { name: 'light' }, FIRST_RENDER));
    const single = container.querySelector<HTMLElement>('.sg-shell-single')!;
    await user.click(within(single).getByRole('button', { name: 'Pienennä valikko' }));
    expect(single).toHaveClass('is-collapsed');
    expect(within(single).getByRole('link', { name: 'Keikat' })).toHaveAttribute('data-tooltip', 'Keikat');

    await user.click(screen.getByRole('button', { name: 'Open drawer (phone)' }));
    const drawer = screen.getByRole('dialog', { name: 'Päävalikko' });
    expect(within(drawer).getByRole('button', { name: 'Sulje valikko' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('inline demo saves on blur, and the fail toggle shows a translated field error', async () => {
    const { user } = renderApp('/styleguide');
    await user.click(await screen.findByRole('button', { name: 'light' }, FIRST_RENDER));
    const venue = screen.getByRole('textbox', { name: 'InlineText · venue' });
    await user.type(venue, '!');
    await user.tab();
    expect(await screen.findByText('InlineText · venue: tallennettu', {}, { timeout: 2000 })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /Make saves fail/ }));
    await user.type(venue, '?');
    await user.tab();
    expect(await screen.findByText('Virheellinen arvo.', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(venue).toHaveValue('Venue X!?');
  });
});
