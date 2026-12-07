import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TaskListQuery } from '../../api/types';
import { useSignedInPartner } from '../../auth/SignedInContext';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { PageHead } from '../../components/PageHead';
import { apiErrorMessage } from '../../i18n/labels';
import { TABLET_QUERY, useMediaQuery } from '../../lib/useMediaQuery';
import { useReference } from '../../reference/useReference';
import { TaskForm } from './TaskForm';
import { TaskRow } from './TaskRow';
import { useTasks } from './hooks';
import { nextTaskSort, readTaskSort, sortTasks, storeTaskSort, type TaskSort } from './taskSort';
import './tasks.css';

type StatusFilter = NonNullable<TaskListQuery['status']>;
const STATUS_FILTERS: StatusFilter[] = ['OPEN', 'DONE', 'ALL'];

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

/**
 * Partners' shared to-do list (UC-017). The owner column sorts client-side (TASK-210): the header
 * cycles A–Ö → Ö–A → the API order; phones (no header row) get a "Järjestys" select instead. The
 * choice is remembered in this browser and applies on top of the status filter and "only mine".
 */
export function TasksPage() {
  const { t } = useTranslation();
  const me = useSignedInPartner();
  const { data: reference } = useReference();
  const partners = reference?.partners ?? [me];
  const [status, setStatus] = useState<StatusFilter>('OPEN');
  const [onlyMine, setOnlyMine] = useState(false);
  const [adding, setAdding] = useState(false);
  const [sort, setSortState] = useState<TaskSort>(readTaskSort);
  const wide = useMediaQuery(TABLET_QUERY);
  const setSort = (next: TaskSort) => {
    setSortState(next);
    storeTaskSort(next);
  };

  const tasks = useTasks({ status, ownerId: onlyMine ? me.id : undefined });
  const shown = tasks.data && sortTasks(tasks.data, sort, partners);
  const overdueCount = tasks.data?.filter((task) => task.overdue).length ?? 0;
  const subtitle = tasks.data
    ? [
        t('tasks.shown', { filter: t(`tasks.filter.${status}`), count: tasks.data.length }),
        overdueCount > 0 && t('tasks.overdueCount', { count: overdueCount }),
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <section className="page tasks-page tasks-scope">
      <PageHead
        title={t('pages.tasks')}
        subtitle={subtitle}
        actions={
          <Button icon={Plus} onClick={() => setAdding(true)}>
            {t('tasks.add')}
          </Button>
        }
      />

      <div className="tasks-filters">
        <div className="segmented" role="group" aria-label={t('tasks.filterLabel')}>
          {STATUS_FILTERS.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {t(`tasks.filter.${s}`)}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          {t('tasks.onlyMine')}
        </label>
        {/* Phones: the owner column (and its sortable header) is hidden. */}
        {!wide && (
          <label className="tasks-sort">
            <span className="tasks-sort-label">{t('table.sortBy')}</span>
            <select
              value={sort ? 'owner' : 'default'}
              onChange={(e) => setSort(e.target.value === 'owner' ? 'asc' : null)}
            >
              <option value="default">{t('tasks.sortDefault')}</option>
              <option value="owner">{t('tasks.field.owner')}</option>
            </select>
          </label>
        )}
      </div>

      {tasks.isPending && <p className="muted">{t('app.loading')}</p>}
      {tasks.isError && (
        <div className="notice notice-error" role="alert">
          <p>{apiErrorMessage(t, tasks.error)}</p>
          <Button size="sm" onClick={() => void tasks.refetch()}>
            {t('app.retry')}
          </Button>
        </div>
      )}
      {tasks.data && tasks.data.length === 0 && <p className="empty">{t('tasks.empty')}</p>}
      {shown && shown.length > 0 && (
        <div className="tasks-table">
          {/* Column headings for the row layout from 600 px. The fields keep their own (visually
              hidden) labels as accessible names; the header is a one-row ARIA table only so the
              owner sort can carry aria-sort. */}
          <div className="tasks-head" role="table" aria-label={t('tasks.columnsLabel')}>
            <div role="row" className="tasks-head-row">
              <span role="columnheader" className="tasks-head-title">
                {t('tasks.field.title')}
              </span>
              <span
                role="columnheader"
                className="tasks-head-owner"
                aria-sort={sort ? ARIA_SORT[sort] : 'none'}
              >
                <button type="button" className="th-sort" onClick={() => setSort(nextTaskSort(sort))}>
                  {t('tasks.field.owner')}
                  <SortIcon sort={sort} />
                </button>
              </span>
              <span role="columnheader" className="tasks-head-due">
                {t('tasks.field.dueDate')}
              </span>
            </div>
          </div>
          <ul className="tasks-list">
            {shown.map((task) => (
              <TaskRow key={task.id} task={task} partners={partners} />
            ))}
          </ul>
        </div>
      )}

      {adding && (
        <Dialog title={t('tasks.newTask')} onClose={() => setAdding(false)}>
          <TaskForm partners={partners} meId={me.id} onDone={() => setAdding(false)} />
        </Dialog>
      )}
    </section>
  );
}

function SortIcon({ sort }: { sort: TaskSort }) {
  if (sort === 'asc') return <ArrowUp className="th-sort-icon is-active" aria-hidden="true" />;
  if (sort === 'desc') return <ArrowDown className="th-sort-icon is-active" aria-hidden="true" />;
  return <ArrowUpDown className="th-sort-icon" aria-hidden="true" />;
}
