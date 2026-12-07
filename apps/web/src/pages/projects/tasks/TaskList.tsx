import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  TASK_PRIORITIES,
  taskSchema,
  type ProjectDetail,
  type Task,
  type TaskFilter,
} from '@whiteboard/core';
import { Button, Card, cn, Select, Spinner } from '@whiteboard/ui';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { useAuth } from '../../../auth/AuthProvider';
import { FormError } from '../../../components/AuthShell';
import { api, downloadFile, errorText } from '../../../lib/api';
import { AddTitleForm } from './AddTitleForm';
import { applyTaskFilter } from './filters';
import { tasksKey, useDependencies, useStatuses, useTasks, useUpdateTask } from './queries';
import { StatusDot } from './StatusDot';
import { pinnedFirst, TaskBoard } from './TaskBoard';
import { TaskCalendar } from './TaskCalendar';
import { TaskDrawer } from './TaskDrawer';
import { TaskFilters } from './TaskFilters';
import { TaskMeta } from './TaskMeta';
import { TaskTimeline } from './TaskTimeline';

type SortBy = 'board' | 'due' | 'priority';
type View = 'list' | 'board' | 'calendar' | 'timeline';

const VIEW_LABEL: Record<View, string> = {
  list: 'List',
  board: 'Board',
  calendar: 'Calendar',
  timeline: 'Timeline',
};

const SORTERS: Record<SortBy, (a: Task, b: Task) => number> = {
  board: (a, b) => a.sortKey - b.sortKey,
  due: (a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity),
  // TASK_PRIORITIES runs low -> urgent; most urgent first.
  priority: (a, b) => TASK_PRIORITIES.indexOf(b.priority) - TASK_PRIORITIES.indexOf(a.priority),
};

function NewTask({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (title: string) =>
      api(`/projects/${projectId}/tasks`, { method: 'POST', body: { title }, schema: taskSchema }),
    onSuccess: (task) =>
      queryClient.setQueryData<Task[]>(tasksKey(projectId), (list) => list && [...list, task]),
  });
  return (
    <>
      <AddTitleForm
        label="New task title"
        placeholder="Add a task"
        button="Add task"
        onAdd={create.mutateAsync}
      />
      <FormError message={errorText(create.error)} />
    </>
  );
}

function TaskRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm hover:bg-surface-2">
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left font-medium text-accent underline"
        onClick={onOpen}
      >
        {task.title}
      </button>
      <TaskMeta task={task} />
    </li>
  );
}

/**
 * The project's tasks as a list (grouped by status, sortable) or a board. Managers add tasks
 * here; anyone opens one.
 */
export function TaskList({ project, canManage }: { project: ProjectDetail; canManage: boolean }) {
  const { user } = useAuth();
  const statuses = useStatuses(project.id);
  const tasks = useTasks(project.id);
  const update = useUpdateTask(project.id);
  const dependencies = useDependencies(project.id);
  const download = useMutation({
    mutationFn: () => downloadFile(`/projects/${project.id}/tasks.ics`),
  });
  const [view, setView] = useState<View>('list');
  const [sortBy, setSortBy] = useState<SortBy>('board');
  const [filter, setFilter] = useState<TaskFilter>({});
  const shown = tasks.data && applyTaskFilter(tasks.data, filter);
  // The open task lives in the address (`?task=`), so a notification or a pasted link opens it.
  const [params, setParams] = useSearchParams();
  const openId = params.get('task');
  const setOpenId = (id: string | null) => setParams(id ? { task: id } : {}, { replace: true });
  const open = tasks.data?.find((t) => t.id === openId);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Tasks</h2>
        <div className="flex items-center gap-2">
          {view === 'list' && (
            <Select
              aria-label="Sort tasks"
              className="w-40"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
            >
              <option value="board">Board order</option>
              <option value="due">Due date</option>
              <option value="priority">Priority</option>
            </Select>
          )}
          <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="View">
            {(['list', 'board', 'calendar', 'timeline'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  'rounded px-3 py-1 text-sm',
                  view === v ? 'bg-surface-2 font-medium text-text' : 'text-muted hover:text-text',
                )}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
          <Button variant="ghost" loading={download.isPending} onClick={() => download.mutate()}>
            Calendar file
          </Button>
        </div>
      </div>
      {canManage && <NewTask projectId={project.id} />}
      {statuses.data && (
        <TaskFilters
          projectId={project.id}
          statuses={statuses.data}
          members={project.members}
          filter={filter}
          onChange={setFilter}
        />
      )}

      {(tasks.isPending || statuses.isPending) && <Spinner />}
      <FormError message={tasks.isError || statuses.isError ? 'Could not load the tasks.' : null} />
      <FormError message={errorText(update.error)} />
      {tasks.data?.length === 0 && view === 'list' && (
        <p className="mt-2 text-sm text-muted">No tasks yet.</p>
      )}
      {shown?.length === 0 && tasks.data && tasks.data.length > 0 && (
        <p className="mt-2 text-sm text-muted">No tasks match these filters.</p>
      )}
      {view === 'calendar' && shown && (
        <TaskCalendar tasks={shown} onOpen={(t) => setOpenId(t.id)} />
      )}
      {view === 'timeline' && shown && (
        <TaskTimeline
          tasks={shown}
          edges={dependencies.data ?? []}
          onOpen={(t) => setOpenId(t.id)}
        />
      )}
      {view === 'board' && shown && statuses.data && (
        <TaskBoard
          tasks={shown}
          statuses={statuses.data}
          canManage={canManage}
          userId={user?.id}
          onOpen={(t) => setOpenId(t.id)}
          onMove={(t, statusId, sortKey) =>
            update.mutate({
              id: t.id,
              sortKey,
              ...(statusId !== t.statusId && { statusId }),
            })
          }
        />
      )}
      {view === 'list' &&
        shown &&
        statuses.data?.map((status) => {
          const column = shown
            .filter((t) => t.statusId === status.id)
            .sort((a, b) => pinnedFirst(a, b) || SORTERS[sortBy](a, b));
          if (column.length === 0) return null;
          return (
            <section key={status.id} aria-label={status.name} className="mt-4">
              <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted">
                <StatusDot color={status.color} />
                {status.name} ({column.length})
              </h3>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {column.map((t) => (
                  <TaskRow key={t.id} task={t} onOpen={() => setOpenId(t.id)} />
                ))}
              </ul>
            </section>
          );
        })}

      {open && statuses.data && (
        <TaskDrawer
          key={open.id}
          task={open}
          project={project}
          statuses={statuses.data}
          canManage={canManage}
          onClose={() => setOpenId(null)}
        />
      )}
    </Card>
  );
}
