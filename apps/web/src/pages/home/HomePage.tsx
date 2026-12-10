import { useQuery } from '@tanstack/react-query';
import { projectListSchema, type Project } from '@whiteboard/core';
import { Spinner } from '@whiteboard/ui';
import { Link } from 'react-router';

import { useAuth } from '../../auth/AuthProvider';
import { FormError } from '../../components/AuthShell';
import { api } from '../../lib/api';
import { useNotificationInbox } from '../../lib/notificationInbox';
import { initials, paleFor } from '../../lib/tiles';
import { STATUS_LABEL } from '../projects/format';

/** Projects still being worked on; delivered and archived ones are not "live". */
const isLive = (p: Project) => p.status !== 'delivered' && p.status !== 'archived';

/** A project's square: its colour (or a pale one) with its initials. */
function ProjectSquare({ project, size }: { project: Project; size: 'tile' | 'row' }) {
  const own = project.color;
  return (
    <span
      aria-hidden="true"
      className={
        size === 'tile'
          ? 'flex size-[65px] items-center justify-center rounded-[14.4px] text-lg font-semibold'
          : 'flex size-7 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold'
      }
      style={{ background: own ?? paleFor(project.id), color: own ? '#fff' : '#323b4a' }}
    >
      {initials(project.name)}
    </span>
  );
}

/** A project on Home, drawn like a Milanote board tile; it opens the project's board. */
function ProjectTile({ project, unseen }: { project: Project; unseen: number }) {
  return (
    <Link
      to={`/projects/${project.id}/canvas`}
      className="group flex w-[120px] flex-col items-center gap-2 rounded-lg p-2 text-center hover:bg-black/5"
    >
      <span className="relative">
        <ProjectSquare project={project} size="tile" />
        {unseen > 0 && (
          <span
            aria-label={`${unseen} new`}
            className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-[#f52929] px-1 text-[10.8px] leading-5 font-semibold text-white"
          >
            {unseen}
          </span>
        )}
      </span>
      <span className="w-full">
        <span className="block truncate text-[13.5px] leading-4 font-semibold">{project.name}</span>
        <span className="block truncate text-[10.8px] text-faint">
          {project.clientName ?? STATUS_LABEL[project.status]}
        </span>
      </span>
    </Link>
  );
}

/**
 * Home, as in the owner's Milanote: a canvas of project tiles (each opens the project's board,
 * where its variations sit as boards) and, on the right, the live projects to pick from.
 */
export function HomePage() {
  const { user } = useAuth();
  const canCreate = user?.role !== 'guest';
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: () => api('/projects', { schema: projectListSchema }),
  });
  const inbox = useNotificationInbox();
  const unseen = new Map<string, number>();
  for (const n of inbox.data?.items ?? []) {
    if (n.readAt === null) unseen.set(n.projectId, (unseen.get(n.projectId) ?? 0) + 1);
  }
  const shown = (projects.data ?? []).filter((p) => p.status !== 'archived');
  const live = shown.filter(isLive);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative flex h-10 shrink-0 items-center px-4">
          <span className="text-[10.8px] text-[#767c86]">Welcome, {user?.name}</span>
          <h1 className="absolute inset-x-0 mx-auto w-fit font-serif text-[19.8px] lining-nums font-semibold">
            Home
          </h1>
        </div>
        <section
          aria-label="Projects"
          className="min-h-0 flex-1 overflow-auto p-8"
          style={{
            backgroundImage: 'var(--wb-dots)',
            backgroundSize: '9px 9px',
          }}
        >
          {projects.isPending && <Spinner />}
          {projects.isError && <FormError message="Could not load your projects." />}
          {projects.data && shown.length === 0 && (
            <p className="text-muted">
              {canCreate
                ? 'No projects yet. Create the first one.'
                : 'You are not on any project yet. A manager will add you.'}
            </p>
          )}
          <ul className="flex flex-wrap gap-4">
            {shown.map((p) => (
              <li key={p.id}>
                <ProjectTile project={p} unseen={unseen.get(p.id) ?? 0} />
              </li>
            ))}
            {canCreate && projects.data && (
              <li>
                <Link
                  to="/projects/new"
                  className="flex w-[120px] flex-col items-center gap-2 rounded-lg p-2 text-center hover:bg-black/5"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-[65px] items-center justify-center rounded-[14.4px] border-2 border-dashed border-faint text-2xl text-faint"
                  >
                    +
                  </span>
                  <span className="text-[13.5px] leading-4 font-semibold">New project</span>
                </Link>
              </li>
            )}
          </ul>
        </section>
      </div>
      <aside
        aria-label="Live projects"
        className="flex w-64 shrink-0 flex-col bg-surface shadow-[-1px_0_0_rgba(0,0,0,0.08)]"
      >
        <h2 className="px-4 pt-4 pb-2 text-[10.8px] font-semibold">Live projects</h2>
        {projects.data && live.length === 0 && <p className="px-4 text-faint">No live projects.</p>}
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {live.map((p) => (
            <li key={p.id}>
              <Link
                to={`/projects/${p.id}/canvas`}
                className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-2"
              >
                <ProjectSquare project={p} size="row" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-[10.8px] text-faint">
                    {p.clientName ? `${p.clientName} · ` : ''}
                    {STATUS_LABEL[p.status]}
                  </span>
                </span>
                {(unseen.get(p.id) ?? 0) > 0 && (
                  <span className="min-w-5 rounded-full bg-[#f52929] px-1 text-center text-[10.8px] leading-5 font-semibold text-white">
                    {unseen.get(p.id)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
