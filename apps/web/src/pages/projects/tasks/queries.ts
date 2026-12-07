import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  dependencyEdgeListSchema,
  savedFilterListSchema,
  savedFilterSchema,
  taskListSchema,
  taskSchema,
  taskStatusListSchema,
  type CreateSavedFilterRequest,
  type Task,
} from '@whiteboard/core';

import { api } from '../../../lib/api';

export const tasksKey = (projectId: string) => ['tasks', projectId] as const;

export const useStatuses = (projectId: string) =>
  useQuery({
    queryKey: ['statuses', projectId],
    queryFn: () => api(`/projects/${projectId}/statuses`, { schema: taskStatusListSchema }),
  });

/** Every "waits for" link in the project (for the timeline's arrows). */
export const useDependencies = (projectId: string) =>
  useQuery({
    queryKey: ['dependencies', projectId],
    queryFn: () => api(`/projects/${projectId}/dependencies`, { schema: dependencyEdgeListSchema }),
  });

export const useTasks = (projectId: string) =>
  useQuery({
    queryKey: tasksKey(projectId),
    queryFn: () => api(`/projects/${projectId}/tasks`, { schema: taskListSchema }),
  });

/**
 * Updates one cached task in place, so a change the Host already answered with does not
 * refetch the whole list. `change` is merged in; pass `null` to drop the task.
 */
export function patchTask(
  queryClient: QueryClient,
  projectId: string,
  taskId: string,
  change: Partial<Task> | null,
) {
  queryClient.setQueryData<Task[]>(tasksKey(projectId), (list) =>
    change === null
      ? list?.filter((t) => t.id !== taskId)
      : list?.map((t) => (t.id === taskId ? { ...t, ...change } : t)),
  );
}

type TaskPatch = Partial<
  Pick<
    Task,
    | 'title'
    | 'description'
    | 'priority'
    | 'startAt'
    | 'dueAt'
    | 'recurrence'
    | 'pinned'
    | 'statusId'
    | 'sortKey'
  >
>;

/** The last request queued for each task. A new request waits for it, so changes arrive in order. */
const taskQueues = new Map<string, Promise<unknown>>();

/**
 * Runs `send` after the earlier requests for the same task have finished, so the Host sees
 * one task's changes in the order they were made (a Done status is not applied before the
 * due date changed in front of it). Requests for other tasks are not held up.
 */
export function inTaskOrder<T>(taskId: string, send: () => Promise<T>): Promise<T> {
  const run = (taskQueues.get(taskId) ?? Promise.resolve()).then(send);
  const tail = run.catch(() => undefined);
  taskQueues.set(taskId, tail);
  void tail.then(() => {
    if (taskQueues.get(taskId) === tail) taskQueues.delete(taskId);
  });
  return run;
}

/**
 * `PATCH /tasks/:id`, shown at once. If the Host refuses, only the fields this change touched
 * on this task go back, so other changes made meanwhile (another card dragged) are kept.
 */
export function useUpdateTask(projectId: string) {
  const queryClient = useQueryClient();
  const key = tasksKey(projectId);
  return useMutation({
    mutationFn: ({ id, ...patch }: TaskPatch & { id: string }) =>
      inTaskOrder(id, () =>
        api(`/tasks/${id}`, { method: 'PATCH', body: patch, schema: taskSchema }),
      ),
    onMutate: async ({ id, ...patch }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Task[]>(key)?.find((t) => t.id === id);
      patchTask(queryClient, projectId, id, patch);
      const undo =
        before && Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof Task]]));
      return { undo: undo as Partial<Task> | undefined };
    },
    onSuccess: (task, { sortKey }) => {
      patchTask(queryClient, projectId, task.id, task);
      // The Host renumbered the column (a drop left no gap): fetch everyone's new positions.
      if (sortKey !== undefined && task.sortKey !== sortKey) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
    onError: (_error, { id }, context) => {
      if (context?.undo) patchTask(queryClient, projectId, id, context.undo);
    },
  });
}

/** One task, for a task card on a board. Refreshed by the live events (see lib/events.ts). */
/** One task, for useQuery or queryClient.fetchQuery. */
export const taskQuery = (taskId: string) => ({
  queryKey: ['task', taskId],
  queryFn: () => api(`/tasks/${taskId}`, { schema: taskSchema }),
});

export const useTask = (taskId: string) => useQuery(taskQuery(taskId));

/** The current person's saved task views on a project. */
export const savedFiltersKey = (projectId: string) => ['saved-filters', projectId] as const;

export const useSavedFilters = (projectId: string) =>
  useQuery({
    queryKey: savedFiltersKey(projectId),
    queryFn: () => api(`/projects/${projectId}/saved-filters`, { schema: savedFilterListSchema }),
  });

export function useCreateSavedFilter(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSavedFilterRequest) =>
      api(`/projects/${projectId}/saved-filters`, {
        method: 'POST',
        body,
        schema: savedFilterSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: savedFiltersKey(projectId) }),
  });
}

export function useDeleteSavedFilter(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/saved-filters/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: savedFiltersKey(projectId) }),
  });
}
