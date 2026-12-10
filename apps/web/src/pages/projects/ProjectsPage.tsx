import { useQuery } from '@tanstack/react-query';
import { projectListSchema, type Project } from '@whiteboard/core';
import { Card, cn, Spinner } from '@whiteboard/ui';
import { useState } from 'react';
import { Link } from 'react-router';

import { useAuth } from '../../auth/AuthProvider';
import { FormError } from '../../components/AuthShell';
import { api } from '../../lib/api';
import { formatDate, ROLE_LABEL, STATUS_LABEL } from './format';
import { CardCover } from './ProjectCover';

type View = 'grid' | 'list';
const VIEW_KEY = 'projects.view';

/** Grid or list, remembered on this computer. */
function readView(): View {
  return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
}

/** Compact row for the list view: colour dot, name and client, then the key facts. */
function ProjectRow({ project: p }: { project: Project }) {
  return (
    <Link
      to={`/projects/${p.id}`}
      className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2 focus-visible:outline-2"
    >
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-full bg-surface-2"
        style={p.color ? { backgroundColor: p.color } : undefined}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{p.name}</span>
        {p.clientName && <span className="block truncate text-muted">{p.clientName}</span>}
      </span>
      <span className="hidden shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[10.8px] md:inline">
        {STATUS_LABEL[p.status]}
      </span>
      <span className="hidden w-32 shrink-0 text-[10.8px] text-muted lg:block">
        Deadline: {formatDate(p.deadline)}
      </span>
      <span className="hidden w-24 shrink-0 text-[10.8px] text-muted sm:block">
        {p.memberCount} {p.memberCount === 1 ? 'person' : 'people'}
      </span>
      <span className="hidden w-24 shrink-0 text-[10.8px] text-muted sm:block">
        {p.myRole ? ROLE_LABEL[p.myRole] : ''}
      </span>
    </Link>
  );
}

export function ProjectsPage() {
  const { user } = useAuth();
  const canCreate = user?.role !== 'guest';
  const [view, setView] = useState<View>(readView);
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: () => api('/projects', { schema: projectListSchema }),
  });

  const chooseView = (next: View) => {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-[19.8px] font-semibold">Projects</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="View">
            {(['grid', 'list'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={view === option}
                onClick={() => chooseView(option)}
                className={cn(
                  'rounded px-3 py-1 ',
                  view === option ? 'bg-surface-2 font-medium text-text' : 'text-muted',
                )}
              >
                {option === 'grid' ? 'Grid' : 'List'}
              </button>
            ))}
          </div>
          {canCreate && (
            <Link
              to="/projects/new"
              className="inline-flex h-9 items-center rounded-md bg-accent px-4 font-medium text-accent-fg hover:bg-accent-hover"
            >
              New project
            </Link>
          )}
        </div>
      </div>

      <div className="mt-6">
        {projects.isPending && <Spinner />}
        {projects.isError && <FormError message="Could not load your projects." />}
        {projects.data && projects.data.length === 0 && (
          <p className="text-muted">
            {canCreate
              ? 'No projects yet. Create the first one.'
              : 'You are not on any project yet. A manager will add you.'}
          </p>
        )}
        {projects.data && projects.data.length > 0 && view === 'list' && (
          <ul
            aria-label="Projects"
            className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface"
          >
            {projects.data.map((p) => (
              <li key={p.id}>
                <ProjectRow project={p} />
              </li>
            ))}
          </ul>
        )}
        {projects.data && projects.data.length > 0 && view === 'grid' && (
          <ul aria-label="Projects" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.data.map((p) => (
              <li key={p.id}>
                <Link to={`/projects/${p.id}`} className="block focus-visible:outline-2">
                  <Card className="h-full overflow-hidden p-4 transition-shadow hover:shadow-md">
                    <CardCover project={p} />
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold">{p.name}</h2>
                      <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[10.8px]">
                        {STATUS_LABEL[p.status]}
                      </span>
                    </div>
                    {p.clientName && <p className="mt-1 text-muted">{p.clientName}</p>}
                    <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10.8px] text-muted">
                      <div>Deadline: {formatDate(p.deadline)}</div>
                      <div>
                        {p.memberCount} {p.memberCount === 1 ? 'person' : 'people'}
                      </div>
                      {p.myRole && <div>You: {ROLE_LABEL[p.myRole]}</div>}
                    </dl>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
