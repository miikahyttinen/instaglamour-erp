import { useTranslation } from 'react-i18next';
import { useSignedInPartner } from '../../auth/SignedInContext';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { SectionLabel } from '../../components/SectionLabel';
import { apiErrorMessage } from '../../i18n/labels';
import { useReference } from '../../reference/useReference';
import { useTasks } from '../tasks/hooks';
import { TaskRow } from '../tasks/TaskRow';
import '../tasks/tasks.css';

/**
 * Omat / For me, section "Omat tehtävät / My tasks" (TASK-210): the signed-in partner's open
 * tasks (`GET /api/tasks?status=OPEN&ownerId=<me>`) in the API order, drawn with the Tasks page row
 * (mark done, overdue rule and tag, details; phone rows as on the Tasks page). The title links to
 * the Tasks page. Same query key as the Tasks page with "only mine" on, so both share one cache and
 * every task change refreshes both.
 */
export function MyTasksSection() {
  const { t } = useTranslation();
  const me = useSignedInPartner();
  const { data: reference } = useReference();
  const partners = reference?.partners ?? [me];
  const query = useTasks({ status: 'OPEN', ownerId: me.id });

  return (
    <section className="my-tasks tasks-scope" aria-labelledby="my-tasks-title">
      <SectionLabel id="my-tasks-title">{t('myEvents.tasks.title')}</SectionLabel>
      {query.isPending && (
        <p className="meta" role="status">
          {t('app.loading')}
        </p>
      )}
      {query.isError && (
        <Notice tone="danger" role="alert">
          <p>{apiErrorMessage(t, query.error)}</p>
          <Button size="sm" onClick={() => void query.refetch()}>
            {t('app.retry')}
          </Button>
        </Notice>
      )}
      {query.data && query.data.length === 0 && <p className="table-empty">{t('myEvents.tasks.empty')}</p>}
      {query.data && query.data.length > 0 && (
        <div className="tasks-table">
          <ul className="tasks-list" aria-labelledby="my-tasks-title">
            {query.data.map((task) => (
              <TaskRow key={task.id} task={task} partners={partners} titleHref="/tasks" />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
