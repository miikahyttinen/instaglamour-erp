import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { MyEvent } from '../../api/types';
import { Button } from '../../components/Button';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { Notice } from '../../components/Notice';
import { PageHead } from '../../components/PageHead';
import { SectionLabel } from '../../components/SectionLabel';
import { StatusTag } from '../../components/StatusTag';
import { apiErrorMessage } from '../../i18n/labels';
import { useLang } from '../../i18n/useLang';
import { useRoleName } from '../../reference/roleNames';
import { myEventDate, myRoleLabel } from './myEventText';
import { MyOffersSection } from './MyOffersSection';
import { MyTasksSection } from './MyTasksSection';
import { useMyEvents } from './queries';
import './myEvents.css';

/**
 * Omat / For me (was My gigs, owner request 2026-11-08; renamed in TASK-210): the signed-in
 * partner's upcoming gigs where they are the producer or play, soonest first ("Omat keikat"); then
 * their open tasks (MyTasksSection) and their offers needing attention (MyOffersSection). Partner
 * start page (`/for-me`; `/my-gigs` and `/year` redirect here); no year selector. Phone rows
 * (TASK-199): line 1 = gig name + "Miehitys kesken" tag, role chips in the top-right corner;
 * line 2 = date · client · venue.
 */
export function MyEventsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const roleName = useRoleName();
  const query = useMyEvents();
  const title = t('pages.forMe');
  const gigsTitle = t('myEvents.title');
  useDocumentTitle(`${title} – ${t('app.name')}`);

  const columns: DataTableColumn<MyEvent>[] = [
    {
      key: 'date',
      phoneBare: true,
      label: t('myEvents.columns.date'),
      className: 'my-events-date',
      cell: (event) => myEventDate(event, lang),
    },
    {
      key: 'event',
      label: t('myEvents.columns.event'),
      primary: true,
      cell: (event) => (
        <Link to={`/gigs/${event.eventId}`} className="my-events-link" title={event.lineupName}>
          {event.lineupName}
        </Link>
      ),
    },
    {
      key: 'venue',
      phoneBare: true,
      label: t('myEvents.columns.venue'),
      // Desktop "venue · client"; phone line 2 reorders it to "client · venue" (TASK-199, CSS only).
      cell: (event) =>
        event.clientName ? (
          <span className="my-events-place">
            <span className="my-events-venue">{event.venue}</span>
            <span className="my-events-sep"> · </span>
            <span className="my-events-client">{event.clientName}</span>
          </span>
        ) : (
          event.venue
        ),
    },
    {
      key: 'roles',
      // Phone: top-right corner of the row; several chips wrap there (TASK-199).
      phoneMain: true,
      label: t('myEvents.columns.roles'),
      className: 'my-events-roles-cell',
      cell: (event) => (
        <span className="my-events-roles">
          {event.roles.map((role, i) => (
            // The producer chip is red (owner request 2026-11-09); musician chips stay neutral.
            <StatusTag key={i} tone={role.kind === 'PRODUCER' ? 'danger' : 'muted'} className="my-events-role">
              {myRoleLabel(t, roleName, role)}
            </StatusTag>
          ))}
        </span>
      ),
    },
    {
      key: 'staffing',
      // Phone: right after the title on line 1 (the title truncates first, TASK-199).
      phoneInline: true,
      label: t('myEvents.columns.staffing'),
      className: 'my-events-staffing',
      cell: (event) => event.notFullyStaffed && <StatusTag tone="warn">{t('events.notFullyStaffed')}</StatusTag>,
    },
  ];

  return (
    <section className="page my-events-page">
      <PageHead title={title} />
      <section className="my-gigs" aria-labelledby="my-gigs-title">
        <SectionLabel id="my-gigs-title">{gigsTitle}</SectionLabel>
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
        {query.data && (
          <DataTable
            columns={columns}
            rows={query.data}
            rowKey={(event) => event.eventId}
            caption={gigsTitle}
            empty={t('myEvents.empty')}
            className="my-events-table"
          />
        )}
      </section>
      <MyTasksSection />
      <MyOffersSection />
    </section>
  );
}

/** The browser tab reads the page name while it is open (the previous title comes back after). */
function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
