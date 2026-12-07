import type { Task } from '@whiteboard/core';

import { formatDate, PRIORITY_LABEL, RECURRENCE_LABEL } from '../format';

/**
 * Assignees, priority, due date, repeat and checklist progress: shown on list rows and board
 * cards.
 */
export function TaskMeta({ task }: { task: Task }) {
  const { done, total } = task.subtaskCounts;
  return (
    <>
      {task.pinned && (
        <span className="text-muted" title="Pinned by a manager: kept at the top">
          📌 Pinned
        </span>
      )}
      <span className="text-muted">
        {task.assignees.map((a) => a.name).join(', ') || 'Unassigned'}
      </span>
      <span>{PRIORITY_LABEL[task.priority]}</span>
      {task.dueAt !== null && <span className="text-muted">Due {formatDate(task.dueAt)}</span>}
      {task.recurrence && (
        <span className="text-muted" title="A new copy is made when this is done">
          ↻ {RECURRENCE_LABEL[task.recurrence]}
        </span>
      )}
      {total > 0 && (
        <span className="text-muted">
          {done}/{total} done
        </span>
      )}
    </>
  );
}
