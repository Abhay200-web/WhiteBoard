import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { taskDependencyListSchema, type Task } from '@whiteboard/core';
import { Button, Select } from '@whiteboard/ui';
import { useState } from 'react';

import { FormError } from '../../../components/AuthShell';
import { api, errorText } from '../../../lib/api';
import { useTasks } from './queries';

const prerequisitesKey = (taskId: string) => ['task-dependencies', taskId] as const;

/**
 * "Waits for" in the task drawer: the tasks this one has to wait for. Managers add and remove
 * them; the Host refuses a loop or a task from another project, and the reason is shown here.
 */
export function TaskDependencies({
  task,
  projectId,
  canManage,
}: {
  task: Task;
  projectId: string;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const tasks = useTasks(projectId);
  const [choice, setChoice] = useState('');
  const prerequisites = useQuery({
    queryKey: prerequisitesKey(task.id),
    queryFn: () => api(`/tasks/${task.id}/dependencies`, { schema: taskDependencyListSchema }),
  });

  const saved = (list: { id: string; title: string }[]) => {
    queryClient.setQueryData(prerequisitesKey(task.id), list);
    void queryClient.invalidateQueries({ queryKey: ['dependencies', projectId] });
  };
  const add = useMutation({
    mutationFn: (dependsOnId: string) =>
      api(`/tasks/${task.id}/dependencies`, {
        method: 'POST',
        body: { dependsOnId },
        schema: taskDependencyListSchema,
      }),
    onSuccess: (list) => {
      saved(list);
      setChoice('');
    },
  });
  const remove = useMutation({
    mutationFn: (dependsOnId: string) =>
      api(`/tasks/${task.id}/dependencies/${dependsOnId}`, {
        method: 'DELETE',
        schema: taskDependencyListSchema,
      }),
    onSuccess: saved,
  });

  const taken = new Set((prerequisites.data ?? []).map((p) => p.id));
  const options = (tasks.data ?? []).filter((t) => t.id !== task.id && !taken.has(t.id));

  return (
    <div>
      {prerequisites.data && prerequisites.data.length > 0 && (
        <ul aria-label="Waits for" className="flex flex-col gap-1">
          {prerequisites.data.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{p.title}</span>
              {canManage && (
                <Button
                  variant="ghost"
                  aria-label={`Remove ${p.title}`}
                  onClick={() => remove.mutate(p.id)}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {prerequisites.data?.length === 0 && (
        <p className="text-sm text-muted">Nothing. This task can start at any time.</p>
      )}
      {canManage && options.length > 0 && (
        <div className="mt-2 flex gap-2">
          <Select
            aria-label="Task to wait for"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">Choose a task</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            disabled={!choice}
            loading={add.isPending}
            onClick={() => add.mutate(choice)}
          >
            Add link
          </Button>
        </div>
      )}
      <FormError message={errorText(add.error, remove.error)} />
    </div>
  );
}
