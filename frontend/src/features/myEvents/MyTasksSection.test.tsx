import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { DESKTOP_QUERY } from '../../lib/useMediaQuery';
import { db } from '../../mocks/data';
import { server } from '../../mocks/server';
import { errorResponse } from '../../mocks/util';
import { installMatchMedia } from '../../test/matchMedia';
import { renderApp, signInMock } from '../../test/renderApp';
import { tasksKey } from '../tasks/hooks';

// Mock tasks (mocks/tasksStore.ts): Partner A owns Task 1 (overdue) and Task 3 (open); Task 2 is
// Partner B's, Task 4 is done.
const section = () => screen.getByRole('region', { name: 'Omat tehtävät' });
const items = () => within(section()).queryAllByTestId('task-item');
const titles = () => items().map((li) => within(li).getAllByRole('link')[0]!.textContent);
const stored = (title: string) => db.tasks.tasks.find((t) => t.title === title)!;

async function openForMe() {
  const utils = renderApp('/for-me');
  await screen.findByRole('heading', { level: 1, name: 'Omat' });
  await within(await screen.findByRole('region', { name: 'Omat tehtävät' })).findByRole('link', { name: 'Task 1' });
  return utils;
}

describe('Omat / For me: "Omat tehtävät" section (TASK-210)', () => {
  beforeEach(() => {
    db.events.events = [];
    db.events.costLines = [];
    db.offers.offers = [];
    signInMock();
  });

  it('sits between the gigs and the offers and lists my open tasks in the API order', async () => {
    await openForMe();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Omat keikat', 'Omat tehtävät', 'Tarjoukset']);
    expect(titles()).toEqual(['Task 1', 'Task 3']);
    // The Tasks page row component, styled like on the Tasks page (phone rows included).
    expect(section()).toHaveClass('tasks-scope');
  });

  it('uses the Tasks page row: overdue, details, title linking to the Tasks page', async () => {
    const { user } = await openForMe();
    const [overdue, other] = items();
    expect(overdue).toHaveClass('task-overdue');
    expect(within(overdue!).getByText('Myöhässä')).toBeInTheDocument();
    expect(other).not.toHaveClass('task-overdue');
    // The title is a link here, not an editable field.
    expect(within(overdue!).queryByLabelText('Otsikko')).not.toBeInTheDocument();
    expect(within(overdue!).getByRole('link', { name: 'Task 1' })).toHaveAttribute('href', '/tasks');
    expect(overdue!.querySelector('.task-title')).toHaveAttribute('title', 'Task 1');

    await user.click(within(overdue!).getByRole('button', { name: 'Näytä tiedot: Task 1' }));
    expect(within(overdue!).getByLabelText('Kuvaus')).toHaveValue('Description 1');
    expect(overdue!.querySelector('.task-tags')).toHaveTextContent('Myöhässä');

    await user.click(within(other!).getByRole('link', { name: 'Task 3' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Tehtävät' })).toBeInTheDocument();
  });

  it('marks a task done with one tap; it leaves the list', async () => {
    const { user } = await openForMe();
    await user.click(within(section()).getByRole('button', { name: 'Merkitse tehdyksi: Task 1' }));
    await waitFor(() => expect(titles()).toEqual(['Task 3']));
    expect(stored('Task 1').status).toBe('DONE');
    // The gigs and offers sections stay.
    expect(screen.getByText('Ei tulevia keikkoja')).toBeInTheDocument();
  });

  it('shows "Ei avoimia tehtäviä" when I have no open tasks', async () => {
    db.tasks.tasks = db.tasks.tasks.filter((t) => t.ownerId !== db.partners[0]!.id || t.status === 'DONE');
    renderApp('/for-me');
    expect(await screen.findByText('Ei avoimia tehtäviä')).toBeInTheDocument();
    expect(items()).toHaveLength(0);
  });

  it('asks only for my open tasks', async () => {
    const urls: string[] = [];
    server.events.on('request:start', ({ request }) => {
      const url = new URL(request.url);
      if (url.pathname === '/api/tasks') urls.push(url.search);
    });
    await openForMe();
    expect(urls).toEqual([`?status=OPEN&ownerId=${db.partners[0]!.id}`]);
    server.events.removeAllListeners();
  });

  it('shares the cache with the Tasks page: changes on either page show on the other', async () => {
    installMatchMedia({ [DESKTOP_QUERY]: true });
    const { user, queryClient } = await openForMe();
    const nav = screen.getByRole('navigation', { name: 'Päävalikko' });

    await user.click(within(section()).getByRole('button', { name: 'Merkitse tehdyksi: Task 1' }));
    await waitFor(() => expect(titles()).toEqual(['Task 3']));

    // Tasks page with "only mine" = the same query as the section.
    await user.click(within(nav).getByRole('link', { name: 'Tehtävät' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Vain omat tehtävät' }));
    await waitFor(() =>
      expect(screen.getAllByTestId('task-item').map((li) => within(li).getByLabelText<HTMLInputElement>('Otsikko').value)).toEqual([
        'Task 3',
      ]),
    );
    expect(queryClient.getQueryCache().findAll({ queryKey: tasksKey })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Merkitse tehdyksi: Task 3' }));
    await waitFor(() => expect(screen.queryAllByTestId('task-item')).toHaveLength(0));

    await user.click(within(nav).getByRole('link', { name: 'Omat' }));
    expect(await screen.findByText('Ei avoimia tehtäviä')).toBeInTheDocument();
  });

  it('shows an error with retry; the other sections still show', async () => {
    let fail = true;
    server.use(
      http.get('/api/tasks', () => (fail ? errorResponse(500, 'VALIDATION_ERROR', 'boom') : HttpResponse.json([]))),
    );
    const { user } = renderApp('/for-me');
    const region = await screen.findByRole('region', { name: 'Omat tehtävät' });
    expect(await within(region).findByRole('alert')).toBeInTheDocument();
    expect(await screen.findByText('Ei tulevia keikkoja')).toBeInTheDocument();
    fail = false;
    await user.click(within(region).getByRole('button', { name: 'Yritä uudelleen' }));
    expect(await screen.findByText('Ei avoimia tehtäviä')).toBeInTheDocument();
  });

  it('English labels', async () => {
    setLanguage('en');
    db.partners[0]!.language = 'en';
    db.tasks.tasks = [];
    renderApp('/for-me');
    expect(await screen.findByRole('heading', { level: 1, name: 'For me' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'My tasks' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'My gigs' })).toBeInTheDocument();
    expect(await screen.findByText('No open tasks')).toBeInTheDocument();
    expect(document.title).toBe('For me – Instaglamour ERP');
  });
});

describe('Omat / For me: rename (TASK-210)', () => {
  beforeEach(() => signInMock());

  it('names the page "Omat" in the menu, the heading and the document title', async () => {
    installMatchMedia({ [DESKTOP_QUERY]: true });
    document.title = 'Instaglamour ERP';
    const { user } = renderApp('/for-me');
    expect(await screen.findByRole('heading', { level: 1, name: 'Omat' })).toBeInTheDocument();
    expect(document.title).toBe('Omat – Instaglamour ERP');
    const nav = screen.getByRole('navigation', { name: 'Päävalikko' });
    const link = within(nav).getByRole('link', { name: 'Omat' });
    expect(link).toHaveAttribute('href', '/for-me');
    expect(link).toHaveAttribute('aria-current', 'page');
    // A single-person icon, distinct from the People icon.
    const icon = link.querySelector('svg')!;
    const peopleIcon = within(nav).getByRole('link', { name: 'Henkilöt' }).querySelector('svg')!;
    expect(icon).toHaveClass('lucide-user');
    expect(peopleIcon).toHaveClass('lucide-users');

    // Leaving the page restores the app title.
    await user.click(within(nav).getByRole('link', { name: 'Henkilöt' }));
    await screen.findByRole('heading', { level: 1, name: 'Henkilöt' });
    expect(document.title).toBe('Instaglamour ERP');
  });

  it.each(['/', '/my-gigs', '/year', '/year/2030'])('%s opens Omat (/for-me)', async (path) => {
    installMatchMedia({ [DESKTOP_QUERY]: true });
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 1, name: 'Omat' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Päävalikko' });
    expect(within(nav).getByRole('link', { name: 'Omat' })).toHaveAttribute('aria-current', 'page');
  });
});
