import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { formatDate } from '../../lib/format';
import { TABLET_QUERY } from '../../lib/useMediaQuery';
import { errorResponse } from '../../mocks/util';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { installMatchMedia } from '../../test/matchMedia';
import { renderApp, signInMock } from '../../test/renderApp';
import { TASK_SORT_STORAGE_KEY } from './taskSort';

const items = () => screen.getAllByTestId('task-item');
const titleInput = (li: HTMLElement) => within(li).getByLabelText<HTMLInputElement>('Otsikko');
const titles = () => items().map((li) => titleInput(li).value);
const itemFor = (title: string) => items().find((li) => titleInput(li).value === title)!;
const stored = (title: string) => db.tasks.tasks.find((t) => t.title === title)!;

/** Records PATCH /api/tasks/:id bodies sent during a test. */
function recordPatches() {
  const bodies: unknown[] = [];
  server.events.on('request:start', async ({ request }) => {
    if (request.method === 'PATCH' && new URL(request.url).pathname.startsWith('/api/tasks/')) {
      bodies.push(await request.clone().json());
    }
  });
  return bodies;
}

afterEach(() => server.events.removeAllListeners());

async function openPage() {
  signInMock();
  const utils = renderApp('/tasks');
  await screen.findByRole('heading', { name: 'Tehtävät' });
  await screen.findByDisplayValue('Task 1');
  return utils;
}

describe('tasks page', () => {
  it('shows open tasks by default, overdue first and highlighted', async () => {
    await openPage();
    expect(titles()).toEqual(['Task 1', 'Task 2', 'Task 3']);
    const overdue = itemFor('Task 1');
    expect(overdue).toHaveClass('task-overdue');
    expect(within(overdue).getByText('Myöhässä')).toBeInTheDocument();
    expect(within(overdue).getByLabelText('Vastuuhenkilö')).toHaveDisplayValue('Partner A');
    expect(itemFor('Task 2')).not.toHaveClass('task-overdue');
    expect(within(itemFor('Task 2')).getByLabelText('Vastuuhenkilö')).toHaveDisplayValue(
      'Partner B',
    );
    expect(within(itemFor('Task 3')).getByLabelText('Eräpäivä')).toHaveValue('');
    expect(titles()).not.toContain('Task 4');
  });

  it('header row: the fields are still named by their own labels; only the owner header is a control', async () => {
    await openPage();
    const head = screen.getByRole('table', { name: 'Tehtävälistan sarakkeet' });
    expect(head).toHaveClass('tasks-head');
    expect(within(head).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Otsikko',
      'Vastuuhenkilö',
      'Eräpäivä',
    ]);
    expect(within(head).getAllByRole('button')).toHaveLength(1);
    // Exactly one control per name per row: the header adds no labels.
    for (const li of items()) {
      for (const name of ['Otsikko', 'Vastuuhenkilö', 'Eräpäivä']) {
        expect(within(li).getAllByLabelText(name, { exact: true })).toHaveLength(1);
      }
    }
    expect(screen.getAllByLabelText('Vastuuhenkilö', { exact: true })).toHaveLength(items().length);
  });

  describe('sort by owner (TASK-210)', () => {
    const ownerHeader = () => screen.getByRole('columnheader', { name: 'Vastuuhenkilö' });
    const ownerSortButton = () => within(ownerHeader()).getByRole('button', { name: 'Vastuuhenkilö' });

    it('the owner header cycles A–Ö, Ö–A and the default order; one owner keeps the default order', async () => {
      const { user } = await openPage();
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'none');
      expect(titles()).toEqual(['Task 1', 'Task 2', 'Task 3']);

      await user.click(ownerSortButton());
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'ascending');
      // Partner A: Task 1 (overdue) before Task 3 (no due date), as in the default order.
      expect(titles()).toEqual(['Task 1', 'Task 3', 'Task 2']);

      await user.click(ownerSortButton());
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'descending');
      expect(titles()).toEqual(['Task 2', 'Task 1', 'Task 3']);

      await user.click(ownerSortButton());
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'none');
      expect(titles()).toEqual(['Task 1', 'Task 2', 'Task 3']);
    });

    it('works with the status filter and "only mine"', async () => {
      const { user } = await openPage();
      await user.click(ownerSortButton());
      await user.click(screen.getByRole('button', { name: 'Kaikki' }));
      // Default (all): Task 1 (overdue), Task 4, Task 2 (by due date), Task 3 (none).
      await waitFor(() => expect(titles()).toEqual(['Task 1', 'Task 3', 'Task 4', 'Task 2']));
      await user.click(ownerSortButton());
      expect(titles()).toEqual(['Task 4', 'Task 2', 'Task 1', 'Task 3']);

      await user.click(screen.getByRole('checkbox', { name: 'Vain omat tehtävät' }));
      await waitFor(() => expect(titles()).toEqual(['Task 1', 'Task 3']));
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'descending');
    });

    it('re-sorts when an owner changes', async () => {
      const { user } = await openPage();
      await user.click(ownerSortButton());
      await user.selectOptions(within(itemFor('Task 1')).getByLabelText('Vastuuhenkilö'), 'Partner C');
      await waitFor(() => expect(titles()).toEqual(['Task 3', 'Task 2', 'Task 1']));
    });

    it('phones: a "Järjestys" select (Oletus · Vastuuhenkilö) sorts by owner A–Ö', async () => {
      const { user } = await openPage();
      const select = screen.getByRole('combobox', { name: 'Järjestys' });
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Oletus', 'Vastuuhenkilö']);
      expect(select).toHaveDisplayValue('Oletus');

      await user.selectOptions(select, 'Vastuuhenkilö');
      expect(titles()).toEqual(['Task 1', 'Task 3', 'Task 2']);
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'ascending');

      // Ö–A (set from the header on a wider screen) still reads "Vastuuhenkilö" here.
      await user.click(ownerSortButton());
      expect(select).toHaveDisplayValue('Vastuuhenkilö');

      await user.selectOptions(select, 'Oletus');
      expect(titles()).toEqual(['Task 1', 'Task 2', 'Task 3']);
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'none');
    });

    it('from 600 px there is no sort select (the header sorts)', async () => {
      installMatchMedia({ [TABLET_QUERY]: true });
      await openPage();
      expect(screen.queryByRole('combobox', { name: 'Järjestys' })).not.toBeInTheDocument();
      expect(ownerSortButton()).toBeInTheDocument();
    });

    it('the choice is remembered in this browser', async () => {
      const { user, unmount } = await openPage();
      await user.click(ownerSortButton());
      await user.click(ownerSortButton());
      expect(window.localStorage.getItem(TASK_SORT_STORAGE_KEY)).toBe('desc');
      unmount();

      const again = await openPage();
      expect(ownerHeader()).toHaveAttribute('aria-sort', 'descending');
      expect(titles()).toEqual(['Task 2', 'Task 1', 'Task 3']);
      await again.user.click(ownerSortButton());
      expect(window.localStorage.getItem(TASK_SORT_STORAGE_KEY)).toBeNull();
    });

    it('English labels', async () => {
      setLanguage('en');
      db.partners[0]!.language = 'en';
      signInMock();
      renderApp('/tasks');
      await screen.findByDisplayValue('Task 1');
      expect(screen.getByRole('columnheader', { name: 'Owner' })).toHaveAttribute('aria-sort', 'none');
      const select = screen.getByRole('combobox', { name: 'Sort by' });
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Default', 'Owner']);
    });
  });

  it('shows each task on one line: title with full-title tooltip, description only when opened', async () => {
    const { user } = await openPage();
    const row = itemFor('Task 1');
    expect(row.querySelector('.task-title')).toHaveAttribute('title', 'Task 1');
    // Phones show the due date as text on the line (the date field is in the opened row).
    expect(row.querySelector('.task-due-short')).toHaveTextContent(
      formatDate(stored('Task 1').dueDate, 'fi'),
    );
    // Closed: no description field, no tags.
    expect(within(row).queryByLabelText('Kuvaus')).not.toBeInTheDocument();
    expect(row.querySelector('.task-tags')).toBeNull();

    const toggle = within(row).getByRole('button', { name: 'Näytä tiedot: Task 1' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveClass('task-has-desc');
    expect(within(itemFor('Task 3')).getByRole('button', { name: /Näytä tiedot/ })).not.toHaveClass(
      'task-has-desc',
    );
    await user.click(toggle);
    expect(row).toHaveClass('task-open');
    const hide = within(row).getByRole('button', { name: 'Piilota tiedot: Task 1' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(hide).toHaveAttribute('aria-controls', row.querySelector('.task-details')!.id);
    expect(within(row).getByLabelText('Kuvaus')).toHaveValue('Description 1');
    expect(row.querySelector('.task-tags')).toHaveTextContent('Myöhässä');

    await user.click(hide);
    expect(within(row).queryByLabelText('Kuvaus')).not.toBeInTheDocument();
  });

  it('has no Edit buttons or edit dialog for existing tasks', async () => {
    await openPage();
    expect(screen.queryByRole('button', { name: /Muokkaa/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tallenna' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('filters: my tasks, done, all', async () => {
    const { user } = await openPage();
    await user.click(screen.getByRole('checkbox', { name: 'Vain omat tehtävät' }));
    await waitFor(() => expect(titles()).toEqual(['Task 1', 'Task 3']));
    await user.click(screen.getByRole('checkbox', { name: 'Vain omat tehtävät' }));

    await user.click(screen.getByRole('button', { name: 'Tehdyt' }));
    await waitFor(() => expect(titles()).toEqual(['Task 4']));
    expect(screen.getByRole('button', { name: 'Tehdyt' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Kaikki' }));
    await waitFor(() => expect(titles()).toHaveLength(4));
  });

  it('marks a task done with one tap and reopens it', async () => {
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: 'Merkitse tehdyksi: Task 2' }));
    await waitFor(() => expect(titles()).not.toContain('Task 2'));
    const task = stored('Task 2');
    expect(task.status).toBe('DONE');
    expect(task.completedAt).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Tehdyt' }));
    await user.click(await screen.findByRole('button', { name: 'Avaa uudelleen: Task 2' }));
    await waitFor(() => expect(titles()).not.toContain('Task 2'));
    expect(task.status).toBe('OPEN');
    expect(task.completedAt).toBeNull();
  });

  it('adds a task with owner defaulting to me', async () => {
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: 'Lisää tehtävä' }));
    const dialog = screen.getByRole('dialog', { name: 'Uusi tehtävä' });
    expect(within(dialog).getByLabelText('Vastuuhenkilö')).toHaveValue(
      '00000000-0000-4000-8000-00000000000a',
    );

    // Missing title → translated error, nothing sent.
    await user.click(within(dialog).getByRole('button', { name: 'Tallenna' }));
    expect(within(dialog).getByText('Pakollinen tieto.')).toBeInTheDocument();
    expect(db.tasks.tasks).toHaveLength(4);

    await user.type(within(dialog).getByLabelText('Otsikko'), 'Task 5');
    await user.type(within(dialog).getByLabelText('Eräpäivä'), '2099-01-01');
    await user.type(within(dialog).getByLabelText('Kuvaus'), 'Description 5');
    await user.click(within(dialog).getByRole('button', { name: 'Tallenna' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(titles()).toContain('Task 5'));
    const created = db.tasks.tasks.find((t) => t.title === 'Task 5')!;
    expect(created).toMatchObject({
      ownerId: '00000000-0000-4000-8000-00000000000a',
      dueDate: '2099-01-01',
      description: 'Description 5',
      status: 'OPEN',
    });
  });

  it('edits the title in place: Enter saves one PATCH, unchanged blur sends nothing', async () => {
    const patches = recordPatches();
    const { user } = await openPage();
    const title = titleInput(itemFor('Task 3'));
    await user.click(title);
    await user.tab();
    expect(patches).toHaveLength(0);

    await user.clear(title);
    await user.type(title, '  Task 3b {Enter}');
    await waitFor(() => expect(stored('Task 3b')).toBeDefined());
    expect(patches).toEqual([{ title: 'Task 3b' }]);
    await user.tab();
    expect(patches).toHaveLength(1);
    await waitFor(() => expect(titles()).toContain('Task 3b'));
  });

  it('Esc restores the saved title; an empty title is not sent', async () => {
    const patches = recordPatches();
    const { user } = await openPage();
    const title = titleInput(itemFor('Task 2'));
    await user.clear(title);
    await user.type(title, 'Something else{Escape}');
    expect(title).toHaveValue('Task 2');

    await user.clear(title);
    await user.tab();
    expect(await screen.findByText('Pakollinen tieto.')).toBeInTheDocument();
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(patches).toHaveLength(0);
    expect(stored('Task 2')).toBeDefined();
  });

  it('changing the owner saves immediately', async () => {
    const patches = recordPatches();
    const { user } = await openPage();
    await user.selectOptions(within(itemFor('Task 3')).getByLabelText('Vastuuhenkilö'), 'Partner C');
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toEqual({ ownerId: '00000000-0000-4000-8000-00000000000c' });
    expect(stored('Task 3').ownerId).toBe('00000000-0000-4000-8000-00000000000c');
    expect(within(itemFor('Task 3')).getByLabelText('Vastuuhenkilö')).toHaveDisplayValue(
      'Partner C',
    );
  });

  it('due date and description save on blur; clearing them sends null', async () => {
    const patches = recordPatches();
    const { user } = await openPage();
    const row = itemFor('Task 3');
    const due = within(row).getByLabelText('Eräpäivä');
    await user.type(due, '2099-01-01');
    await user.tab();
    await waitFor(() => expect(stored('Task 3').dueDate).toBe('2099-01-01'));

    await user.click(within(itemFor('Task 3')).getByRole('button', { name: /Näytä tiedot/ }));
    const desc = within(itemFor('Task 3')).getByLabelText('Kuvaus');
    await user.type(desc, 'Line 1{Enter}Line 2');
    expect(patches).toHaveLength(1);
    await user.tab();
    await waitFor(() => expect(stored('Task 3').description).toBe('Line 1\nLine 2'));

    await user.click(within(itemFor('Task 1')).getByRole('button', { name: /Näytä tiedot/ }));
    await user.clear(within(itemFor('Task 1')).getByLabelText('Kuvaus'));
    await user.tab();
    await waitFor(() => expect(stored('Task 1').description).toBeNull());
    expect(patches).toEqual([
      { dueDate: '2099-01-01' },
      { description: 'Line 1\nLine 2' },
      { description: null },
    ]);
  });

  it('an inline save error shows the translated field code and keeps the typed value', async () => {
    server.use(
      http.patch('/api/tasks/:id', () =>
        errorResponse(400, 'VALIDATION_ERROR', 'Server English text', { title: 'TOO_LONG' }),
      ),
    );
    const { user } = await openPage();
    const title = titleInput(itemFor('Task 2'));
    await user.type(title, ' x');
    await user.tab();
    expect(await screen.findByText('Teksti on liian pitkä.')).toBeInTheDocument();
    expect(title).toHaveValue('Task 2 x');
    expect(screen.queryByText('Server English text')).not.toBeInTheDocument();
    expect(stored('Task 2')).toBeDefined();
  });

  it('deletes a task only after confirmation', async () => {
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: 'Poista: Task 2' }));
    const dialog = screen.getByRole('dialog', { name: 'Poista tehtävä' });
    expect(within(dialog).getByText('Poistetaanko tehtävä ”Task 2”?')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Peruuta' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.tasks.tasks).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: 'Poista: Task 2' }));
    await user.click(screen.getByRole('button', { name: 'Kyllä, poista' }));
    await waitFor(() => expect(titles()).not.toContain('Task 2'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.tasks.tasks.some((t) => t.title === 'Task 2')).toBe(false);
  });

  it('shows translated field errors from the server, never its message', async () => {
    server.use(
      http.post('/api/tasks', () =>
        errorResponse(400, 'VALIDATION_ERROR', 'Server English text', { title: 'TOO_LONG' }),
      ),
    );
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: 'Lisää tehtävä' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Otsikko'), 'Task 6');
    await user.click(within(dialog).getByRole('button', { name: 'Tallenna' }));
    expect(await within(dialog).findByText('Teksti on liian pitkä.')).toBeInTheDocument();
    expect(screen.queryByText('Server English text')).not.toBeInTheDocument();
  });

  it('works in English', async () => {
    signInMock('partner.b@example.com');
    setLanguage('en');
    renderApp('/tasks');
    expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    expect(await screen.findByText('Overdue')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Owner')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Mark done: Task 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add task' })).toBeInTheDocument();
  });
});
