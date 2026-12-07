// TASK-207 (api-contract "Whole-row click in list tables"): `rowHref` on ExcelTable / DataTable and
// `useRowLink` for hand-written rows. Synthetic data only (BR-090).
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TABLET_QUERY } from '../lib/useMediaQuery';
import { installMatchMedia } from '../test/matchMedia';
import { DataTable } from './DataTable';
import { ExcelTable } from './ExcelTable';
import { useLocalTableState, type ExcelColumn } from './excelTableState';
import { useRowLink } from './rowLink';

interface Row {
  id: number;
  name: string;
  city: string;
}

const ROWS: Row[] = [
  { id: 1, name: 'Item 1', city: 'City A' },
  { id: 2, name: 'Item 2', city: 'City B' },
];

const onButton = vi.fn();
const onSelect = vi.fn();

const COLUMNS: ExcelColumn<Row>[] = [
  { key: 'name', label: 'Name', primary: true, cell: (r) => <Link to={`/items/${r.id}`}>{r.name}</Link> },
  { key: 'city', label: 'City', cell: (r) => <Link to={`/cities/${r.city}`}>{r.city}</Link> },
  { key: 'note', label: 'Note', cell: (r) => <span>Note {r.id}</span> },
  {
    key: 'pick',
    label: 'Pick',
    cell: (r) => (
      <div className="inline-field">
        <label htmlFor={`pick-${r.id}`}>Pick {r.id}</label>
        <select id={`pick-${r.id}`} defaultValue="a" onChange={onSelect}>
          <option value="a">A</option>
          <option value="b">B</option>
        </select>
        <p className="field-error">Error {r.id}</p>
      </div>
    ),
  },
  {
    key: 'act',
    label: 'Act',
    cell: (r) => (
      <button type="button" onClick={onButton}>
        Act {r.id}
        <svg data-testid={`icon-${r.id}`} />
      </button>
    ),
  },
];

function Path() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

function Excel({ href = true }: { href?: boolean }) {
  const state = useLocalTableState();
  return (
    <ExcelTable
      {...state}
      caption="Items"
      columns={COLUMNS}
      rows={ROWS}
      rowKey={(r) => r.id}
      rowClassName={() => 'own-class'}
      rowHref={href ? (r) => `/items/${r.id}` : undefined}
    />
  );
}

function renderAt(ui: ReactNode) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/list']}>
      {ui}
      <Path />
    </MemoryRouter>,
  );
  return { user, path: () => screen.getByTestId('path').textContent };
}

const rowOf = (text: string) => screen.getByText(text).closest('tr, li') as HTMLElement;

let open: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  open = vi.spyOn(window, 'open').mockImplementation(() => null);
  onButton.mockClear();
  onSelect.mockClear();
});
afterEach(() => {
  open.mockRestore();
  window.getSelection()?.removeAllRanges();
});

describe('ExcelTable rowHref (TASK-207) from 600 px', () => {
  beforeEach(() => installMatchMedia({ [TABLET_QUERY]: true }));

  it('a click on a plain cell opens the row item; rows get the pointer class and keep their own class', async () => {
    const { user, path } = renderAt(<Excel />);
    const row = rowOf('Note 2');
    expect(row).toHaveClass('own-class', 'is-row-link');
    // No extra tab stop: the row itself is not focusable.
    expect(row).not.toHaveAttribute('tabindex');
    await user.click(screen.getByText('Note 2'));
    expect(path()).toBe('/items/2');
    expect(open).not.toHaveBeenCalled();
  });

  it('a click on the cell padding (the td itself) opens the row item', async () => {
    const { user, path } = renderAt(<Excel />);
    await user.click(screen.getByText('Note 1').closest('td')!);
    expect(path()).toBe('/items/1');
  });

  it('a link in the row keeps its own target (e.g. the client)', async () => {
    const { user, path } = renderAt(<Excel />);
    await user.click(screen.getByRole('link', { name: 'City B' }));
    expect(path()).toBe('/cities/City B');
  });

  it('selects, their labels / error text, buttons and icons in buttons do not open the row', async () => {
    const { user, path } = renderAt(<Excel />);
    const select = screen.getByRole('combobox', { name: 'Pick 1' });
    await user.click(select);
    await user.selectOptions(select, 'b');
    expect(onSelect).toHaveBeenCalledTimes(1);
    await user.click(screen.getByText('Error 1'));
    await user.click(screen.getByRole('button', { name: 'Act 1' }));
    await user.click(screen.getByTestId('icon-1'));
    expect(onButton).toHaveBeenCalledTimes(2);
    expect(path()).toBe('/list');
    expect(open).not.toHaveBeenCalled();
  });

  it('Ctrl / Cmd-click and middle-click open the item in a new tab and stay on the list', async () => {
    const { user, path } = renderAt(<Excel />);
    await user.keyboard('{Control>}');
    await user.click(screen.getByText('Note 1'));
    await user.keyboard('{/Control}');
    await user.keyboard('{Meta>}');
    await user.click(screen.getByText('Note 2'));
    await user.keyboard('{/Meta}');
    await user.pointer({ keys: '[MouseMiddle]', target: screen.getByText('Note 1') });
    expect(open.mock.calls).toEqual([
      ['/items/1', '_blank', 'noopener'],
      ['/items/2', '_blank', 'noopener'],
      ['/items/1', '_blank', 'noopener'],
    ]);
    expect(path()).toBe('/list');
  });

  it('a middle-click on a control in the row does nothing extra', async () => {
    renderAt(<Excel />);
    fireEvent(screen.getByRole('button', { name: 'Act 1' }), new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(open).not.toHaveBeenCalled();
  });

  it('no navigation when text in the row is selected (drag-select)', () => {
    const { path } = renderAt(<Excel />);
    const note = screen.getByText('Note 1');
    const range = document.createRange();
    range.selectNodeContents(note);
    window.getSelection()!.addRange(range);
    fireEvent.click(note);
    expect(path()).toBe('/list');
    // With the selection gone, the click opens the item.
    window.getSelection()!.removeAllRanges();
    fireEvent.click(note);
    expect(path()).toBe('/items/1');
  });

  it('a selection elsewhere on the page does not block the row click', () => {
    const { path } = renderAt(
      <>
        <p>Outside text</p>
        <Excel />
      </>,
    );
    const range = document.createRange();
    range.selectNodeContents(screen.getByText('Outside text'));
    window.getSelection()!.addRange(range);
    fireEvent.click(screen.getByText('Note 2'));
    expect(path()).toBe('/items/2');
  });

  it('without rowHref the rows are plain', async () => {
    const { user, path } = renderAt(<Excel href={false} />);
    const row = rowOf('Note 1');
    expect(row).not.toHaveClass('is-row-link');
    await user.click(screen.getByText('Note 1'));
    expect(path()).toBe('/list');
  });
});

describe('ExcelTable rowHref on phone rows (< 600 px)', () => {
  it('a click on a plain cell opens the item; links and controls keep their own action', async () => {
    installMatchMedia({});
    const { user, path } = renderAt(<Excel />);
    await user.click(screen.getByRole('button', { name: 'Act 2' }));
    expect(path()).toBe('/list');
    await user.click(screen.getByText('Note 2'));
    expect(path()).toBe('/items/2');
  });
});

describe('DataTable rowHref (TASK-207)', () => {
  it('opens the row item; buttons and links keep their own action; tables without it need no router', async () => {
    const { user, path } = renderAt(
      <DataTable caption="Plain" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} rowHref={(r) => `/items/${r.id}`} />,
    );
    const table = screen.getByRole('table', { name: 'Plain' });
    await user.click(within(table).getByRole('button', { name: 'Act 1' }));
    expect(path()).toBe('/list');
    await user.click(within(table).getByRole('link', { name: 'City A' }));
    expect(path()).toBe('/cities/City A');
  });

  it('a plain cell click navigates', async () => {
    const { user, path } = renderAt(
      <DataTable caption="Plain" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} rowHref={(r) => `/items/${r.id}`} />,
    );
    await user.click(screen.getByText('Note 2'));
    expect(path()).toBe('/items/2');
  });
});

function HandList() {
  const rowLink = useRowLink();
  return (
    <ul>
      {ROWS.map((r) => {
        const link = rowLink(`/items/${r.id}`)!;
        return (
          <li key={r.id} {...link}>
            <span>Text {r.id}</span>
            <button type="button" onClick={onButton}>
              Do {r.id}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

describe('useRowLink on a hand-written list', () => {
  it('opens the item on a row click, not on its button', async () => {
    const { user, path } = renderAt(<HandList />);
    await user.click(screen.getByRole('button', { name: 'Do 1' }));
    expect(onButton).toHaveBeenCalledTimes(1);
    expect(path()).toBe('/list');
    await user.click(screen.getByText('Text 1'));
    expect(path()).toBe('/items/1');
  });
});
