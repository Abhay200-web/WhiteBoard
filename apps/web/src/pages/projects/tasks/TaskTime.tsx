import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { timeLogSchema, type TimeLog } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';

import { useAuth } from '../../../auth/AuthProvider';
import { FormError } from '../../../components/AuthShell';
import { api, errorText } from '../../../lib/api';

const timeKey = (taskId: string) => ['task-time', taskId] as const;

/** "1h 05m", "12m", or "under a minute". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes === 0) return 'under a minute';
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}

const whenText = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * "Time" in the task drawer: one timer per person, on any task. Starting it stops the timer
 * the person had running elsewhere. The total counts finished runs; a running one is listed.
 */
export function TaskTime({ taskId }: { taskId: string }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const log = useQuery({
    queryKey: timeKey(taskId),
    queryFn: () => api(`/tasks/${taskId}/time`, { schema: timeLogSchema }),
  });
  const saved = (next: TimeLog) => queryClient.setQueryData(timeKey(taskId), next);
  const start = useMutation({
    mutationFn: () => api(`/tasks/${taskId}/time/start`, { method: 'POST', schema: timeLogSchema }),
    onSuccess: saved,
  });
  const stop = useMutation({
    mutationFn: () => api(`/tasks/${taskId}/time/stop`, { method: 'POST', schema: timeLogSchema }),
    onSuccess: saved,
  });

  const running = log.data?.entries.some((e) => e.endedAt === null && e.userId === user?.id);

  return (
    <div>
      <p className="text-sm text-muted">Logged {formatDuration(log.data?.totalMs ?? 0)}</p>
      <div className="mt-1.5">
        {running ? (
          <Button variant="secondary" loading={stop.isPending} onClick={() => stop.mutate()}>
            Stop timer
          </Button>
        ) : (
          <Button variant="secondary" loading={start.isPending} onClick={() => start.mutate()}>
            Start timer
          </Button>
        )}
      </div>
      {log.data && log.data.entries.length > 0 && (
        <ul aria-label="Time entries" className="mt-2 flex flex-col gap-1">
          {log.data.entries.map((e) => (
            <li key={e.id} className="flex justify-between gap-2 text-sm">
              <span>
                {e.userName} · {whenText(e.startedAt)}
              </span>
              <span className="text-muted">
                {e.endedAt === null ? 'running' : formatDuration(e.endedAt - e.startedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <FormError message={errorText(start.error, stop.error)} />
    </div>
  );
}
