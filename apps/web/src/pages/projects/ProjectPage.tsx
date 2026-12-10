import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  PROJECT_STATUS_FLOW,
  projectDetailSchema,
  type ProjectDetail,
  type ProjectStatus,
} from '@whiteboard/core';
import { isRichTextEmpty, RichTextView } from '@whiteboard/editor';
import { Button, Card, Spinner } from '@whiteboard/ui';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { useAuth } from '../../auth/AuthProvider';
import { FormError } from '../../components/AuthShell';
import { api, ApiError } from '../../lib/api';
import { EditProjectDialog } from './EditProjectDialog';
import { PageCover } from './ProjectCover';
import { formatDate, ROLE_LABEL, STATUS_ACTION, STATUS_LABEL } from './format';
import { ProjectFilesCard } from './ProjectFilesCard';
import { ProjectMembersCard } from './ProjectMembersCard';
import { ProjectStatusesCard } from './ProjectStatusesCard';
import { TaskList } from './tasks/TaskList';
import { canManageProject, useProject } from './useProject';

function StatusControls({ project }: { project: ProjectDetail }) {
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: (status: ProjectStatus) =>
      api(`/projects/${project.id}/status`, {
        method: 'POST',
        body: { status },
        schema: projectDetailSchema,
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['project', project.id], updated);
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        {PROJECT_STATUS_FLOW[project.status].map((next) => (
          <Button
            key={next}
            variant={next === 'archived' ? 'ghost' : 'secondary'}
            loading={move.isPending && move.variables === next}
            onClick={() => move.mutate(next)}
          >
            {STATUS_ACTION[next]}
          </Button>
        ))}
      </div>
      <FormError message={move.error instanceof ApiError ? move.error.message : null} />
    </div>
  );
}

/** Project overview: details, brief, tasks, people and files. */
export function ProjectPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const project = useProject(id);

  if (project.isPending) return <Spinner />;
  if (project.isError || !project.data) {
    const notFound = project.error instanceof ApiError && project.error.status === 404;
    return (
      <div>
        <h1 className="font-serif text-[19.8px] font-semibold">
          {notFound ? 'Project not found' : 'Something went wrong'}
        </h1>
        <p className="mt-2 text-muted">
          {notFound
            ? 'It may not exist, or you may not be on it.'
            : 'Could not load this project. Try again in a moment.'}
        </p>
        <Link to="/projects" className="mt-3 inline-block text-muted hover:text-text">
          ← Back to projects
        </Link>
      </div>
    );
  }

  const p = project.data;
  const canManage = canManageProject(user, p);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <Link to="/projects" className="text-muted hover:text-text">
          ← Back to projects
        </Link>
        <div className="mt-3">
          <PageCover project={p} />
        </div>
        <nav aria-label="Project" className="mt-4 flex gap-1 border-b border-line">
          <span
            aria-current="page"
            className="-mb-px border-b-2 border-accent px-3 py-2 font-medium"
          >
            Overview
          </span>
          <Link
            to={`/projects/${p.id}/canvas`}
            className="-mb-px border-b-2 border-transparent px-3 py-2 text-muted hover:text-text"
          >
            Open board
          </Link>
          <Link
            to={`/projects/${p.id}/dashboard`}
            className="-mb-px border-b-2 border-transparent px-3 py-2 text-muted hover:text-text"
          >
            Dashboard
          </Link>
        </nav>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="font-serif text-[19.8px] font-semibold">{p.name}</h1>
            {p.clientName && <p className="text-muted">{p.clientName}</p>}
          </div>
          <span
            className="rounded-full bg-surface px-3 py-1 text-[10.8px] font-semibold shadow-card"
            aria-label="Project status"
          >
            {STATUS_LABEL[p.status]}
          </span>
          {canManage && (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit project
              </Button>
              <StatusControls project={p} />
            </>
          )}
        </div>
        {editing && <EditProjectDialog project={p} onClose={() => setEditing(false)} />}
      </div>

      <Card>
        <h2 className="font-semibold">Details</h2>
        <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Start date</dt>
            <dd>{formatDate(p.startDate)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Deadline</dt>
            <dd>{formatDate(p.deadline)}</dd>
          </div>
          {p.budget !== null && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Budget</dt>
              <dd>{p.budget.toLocaleString()}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Your role</dt>
            <dd>{p.myRole ? ROLE_LABEL[p.myRole] : 'Admin'}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="font-semibold">Brief</h2>
        {isRichTextEmpty(p.brief) || !p.brief ? (
          <p className="mt-2 text-muted">No brief written yet.</p>
        ) : (
          <RichTextView value={p.brief} />
        )}
      </Card>

      {p.instructions && !isRichTextEmpty(p.instructions) && (
        <Card>
          <h2 className="font-semibold">Instructions</h2>
          <RichTextView value={p.instructions} />
        </Card>
      )}

      <TaskList project={p} canManage={canManage} />
      <ProjectMembersCard project={p} canManage={canManage} />
      <ProjectFilesCard projectId={p.id} canManage={canManage} />
      {canManage && <ProjectStatusesCard projectId={p.id} />}
    </div>
  );
}
